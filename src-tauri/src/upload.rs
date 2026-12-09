//! File upload (multipart `SYNO.Chat.Post create`) and download (`SYNO.Chat.Post.File get`)
//! with progress events for the webview.

use std::path::Path;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt};

use crate::api;
use crate::error::{AppError, Result};
use crate::session::Session;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadRequest {
    pub channel_id: i64,
    pub path: Option<String>,
    pub bytes: Option<Vec<u8>>,
    pub file_name: String,
    pub message: Option<String>,
    pub thread_id: Option<i64>,
    pub upload_id: String,
}

#[derive(Clone, Serialize)]
pub struct Progress<'a> {
    pub id: &'a str,
    pub sent: u64,
    pub total: u64,
}

const PROGRESS_EVERY: std::time::Duration = std::time::Duration::from_millis(250);
const CHUNK: usize = 256 * 1024;
/// An upload is aborted when the server accepts no data at all for this long (a dead connection).
const STALL_AFTER: std::time::Duration = std::time::Duration::from_secs(120);
/// After the last byte is sent the server still has to store the file; allow it this long to answer.
const SERVER_BUSY_AFTER_SEND: std::time::Duration = std::time::Duration::from_secs(30 * 60);

pub async fn upload(app: &AppHandle, http: &reqwest::Client, session: &Session, req: UploadRequest) -> Result<Value> {
    // Read the file piece by piece while sending: a multi-GB file must not be loaded into memory (twice) first.
    let (reader, total): (Box<dyn AsyncRead + Unpin + Send>, u64) = match (&req.path, req.bytes) {
        (Some(p), _) => {
            let f = tokio::fs::File::open(p).await.map_err(|e| AppError::Other(format!("read {p}: {e}")))?;
            let len = f.metadata().await.map_err(|e| AppError::Other(format!("read {p}: {e}")))?.len();
            (Box::new(f), len)
        }
        (None, Some(b)) => {
            let len = b.len() as u64;
            (Box::new(std::io::Cursor::new(b)), len)
        }
        _ => return Err(AppError::Other("upload needs a path or bytes".into())),
    };
    let mime = mime_guess::from_path(&req.file_name).first_or_octet_stream().to_string();

    let app2 = app.clone();
    // Bytes already handed to the HTTP client and the start time: they go into the failure message, because a
    // multi-GB upload that dies needs "after how long / how much" to tell a timeout from a dropped connection.
    let sent_total = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
    let sent_ref = sent_total.clone();
    let started = std::time::Instant::now();
    // Milliseconds since `started` of the last chunk the HTTP client pulled (it stops pulling when the connection
    // stalls), and of the end of the file (0 = still sending).
    let activity_ms = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
    let finished_ms = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
    let (activity_ref, finished_ref) = (activity_ms.clone(), finished_ms.clone());
    let id = req.upload_id.clone();
    let stream = futures_util::stream::unfold((reader, 0u64, std::time::Instant::now()), move |(mut r, sent, last)| {
        let (app, id, sent_ref) = (app2.clone(), id.clone(), sent_ref.clone());
        let (activity_ref, finished_ref) = (activity_ref.clone(), finished_ref.clone());
        async move {
            let mut buf = vec![0u8; CHUNK];
            match r.read(&mut buf).await {
                Ok(0) => {
                    finished_ref.store((started.elapsed().as_millis() as u64).max(1), std::sync::atomic::Ordering::Relaxed);
                    None
                }
                Ok(n) => {
                    buf.truncate(n);
                    let sent = sent + n as u64;
                    sent_ref.store(sent, std::sync::atomic::Ordering::Relaxed);
                    activity_ref.store(started.elapsed().as_millis() as u64, std::sync::atomic::Ordering::Relaxed);
                    // At most ~4 progress events a second: on a fast LAN every 256KB chunk would flood the webview.
                    let last = if last.elapsed() >= PROGRESS_EVERY || sent == total {
                        let _ = app.emit("chat://upload-progress", Progress { id: &id, sent, total });
                        std::time::Instant::now()
                    } else { last };
                    Some((Ok::<_, std::io::Error>(buf), (r, sent, last)))
                }
                Err(e) => Some((Err(e), (r, sent, last))),
            }
        }
    });
    let part = reqwest::multipart::Part::stream_with_length(reqwest::Body::wrap_stream(stream), total)
        .file_name(req.file_name.clone())
        .mime_str(&mime)
        .map_err(|e| AppError::Other(e.to_string()))?;

    let mut form = reqwest::multipart::Form::new()
        .text("api", "SYNO.Chat.Post")
        .text("method", "create")
        .text("version", "5")
        .text("channel_id", req.channel_id.to_string())
        .text("type", "file")
        .text("message", req.message.unwrap_or_default());
    // No `is_thread` at all: on the multipart path the server reads it as a string, and even "false" made it
    // create a "게시물 생성" system post. Comments carry thread_id only, like the official client.
    if let Some(t) = req.thread_id {
        form = form.text("thread_id", t.to_string());
    }
    if let Some(c) = &session.conn_id {
        form = form.text("conn_id", c.clone());
    }
    form = form.part("file", part);

    let describe = |what: String| {
        let sent = sent_total.load(std::sync::atomic::Ordering::Relaxed);
        let msg = format!("{what} · 보낸 양 {:.2}/{:.2} GB · {}초 경과", sent as f64 / 1e9, total as f64 / 1e9, started.elapsed().as_secs());
        log::warn!("upload failed: {msg}");
        AppError::Http(msg)
    };
    let send = http
        .post(session.entry_url())
        .query(&[("_sid", &session.sid), ("SynoToken", &session.synotoken)])
        .multipart(form)
        .send();
    tokio::pin!(send);
    // No overall limit (the official client allows 24 h). Two things are watched instead: no byte accepted for
    // STALL_AFTER while sending, or no answer within SERVER_BUSY_AFTER_SEND after the last byte went out.
    let resp = loop {
        tokio::select! {
            r = &mut send => break r,
            _ = tokio::time::sleep(std::time::Duration::from_secs(5)) => {
                let now = started.elapsed().as_millis() as u64;
                let done_at = finished_ms.load(std::sync::atomic::Ordering::Relaxed);
                if done_at == 0 {
                    let idle = now.saturating_sub(activity_ms.load(std::sync::atomic::Ordering::Relaxed));
                    if idle > STALL_AFTER.as_millis() as u64 {
                        return Err(describe(format!("timed out: {}초 동안 서버가 데이터를 받지 않았어요", idle / 1000)));
                    }
                } else if now.saturating_sub(done_at) > SERVER_BUSY_AFTER_SEND.as_millis() as u64 {
                    return Err(describe("timed out: 파일은 다 보냈지만 서버가 30분 동안 응답하지 않았어요".to_string()));
                }
            }
        }
    };
    let resp = match resp {
        Ok(r) => r,
        Err(e) => {
            let AppError::Http(m) = AppError::from(e) else { unreachable!() };
            return Err(describe(m));
        }
    };
    let status = resp.status();
    let body: Value = resp.json().await.map_err(|e| describe(format!("응답 읽기 실패 {status}: {e}")))?;
    if body.get("success").and_then(Value::as_bool).unwrap_or(false) {
        Ok(body.get("data").cloned().unwrap_or(Value::Null))
    } else {
        let code = body.pointer("/error/code").and_then(Value::as_i64).unwrap_or(-1);
        Err(AppError::Api { api: "SYNO.Chat.Post".into(), method: "create".into(), code })
    }
}

/// `SYNO.Chat.User set v3` with an `avatar` file part (the official client's profile picture upload).
pub async fn upload_avatar(http: &reqwest::Client, session: &Session, file_name: String, bytes: Vec<u8>) -> Result<Value> {
    let mime = mime_guess::from_path(&file_name).first_or_octet_stream().to_string();
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(file_name)
        .mime_str(&mime)
        .map_err(|e| AppError::Other(e.to_string()))?;
    let form = reqwest::multipart::Form::new()
        .text("api", "SYNO.Chat.User")
        .text("method", "set")
        .text("version", "3")
        .part("avatar", part);
    let resp = http
        .post(session.entry_url())
        .query(&[("_sid", &session.sid), ("SynoToken", &session.synotoken)])
        .multipart(form)
        .send()
        .await?;
    let status = resp.status();
    let body: Value = resp.json().await.map_err(|e| AppError::Http(format!("{status}: {e}")))?;
    if body.get("success").and_then(Value::as_bool).unwrap_or(false) {
        Ok(body.get("data").cloned().unwrap_or(Value::Null))
    } else {
        let code = body.pointer("/error/code").and_then(Value::as_i64).unwrap_or(-1);
        Err(AppError::Api { api: "SYNO.Chat.User".into(), method: "set".into(), code })
    }
}

pub async fn download(app: &AppHandle, http: &reqwest::Client, session: &Session, post_id: i64, save_path: &str) -> Result<String> {
    let mut params = Map::new();
    params.insert("post_id".into(), Value::from(post_id));
    let url = api::media_url(session, "SYNO.Chat.Post.File", "get", 2, &params);
    let resp = http.get(url).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::Http(format!("download failed: {}", resp.status())));
    }
    let total = resp.content_length().unwrap_or(0);
    if let Some(parent) = Path::new(save_path).parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let mut file = tokio::fs::File::create(save_path).await.map_err(|e| AppError::Other(format!("create {save_path}: {e}")))?;
    let mut stream = resp.bytes_stream();
    let mut done: u64 = 0;
    let id = format!("dl:{post_id}");
    let mut last_emit = std::time::Instant::now();
    use tokio::io::AsyncWriteExt;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        file.write_all(&chunk).await.map_err(|e| AppError::Other(e.to_string()))?;
        done += chunk.len() as u64;
        if last_emit.elapsed() >= PROGRESS_EVERY || done == total {
            let _ = app.emit("chat://download-progress", Progress { id: &id, sent: done, total });
            last_emit = std::time::Instant::now();
        }
    }
    file.flush().await.map_err(|e| AppError::Other(e.to_string()))?;
    Ok(save_path.to_string())
}

/// Largest text file the in-app viewer reads (Markdown); bigger files are only offered for download.
const MAX_TEXT_BYTES: usize = 5 * 1024 * 1024;

/// A posted file's contents as text (UTF-8, invalid bytes replaced), for the in-app Markdown viewer.
pub async fn read_text(http: &reqwest::Client, session: &Session, post_id: i64) -> Result<String> {
    let mut params = Map::new();
    params.insert("post_id".into(), Value::from(post_id));
    let url = api::media_url(session, "SYNO.Chat.Post.File", "get", 2, &params);
    let resp = http.get(url).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::Http(format!("file read failed: {}", resp.status())));
    }
    let mut buf: Vec<u8> = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        buf.extend_from_slice(&chunk?);
        if buf.len() > MAX_TEXT_BYTES {
            return Err(AppError::Other("파일이 너무 커서(5MB 초과) 미리 볼 수 없습니다".into()));
        }
    }
    Ok(String::from_utf8_lossy(&buf).into_owned())
}
