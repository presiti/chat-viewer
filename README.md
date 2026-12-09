# Chat Viewer

Synology Chat용 경량 데스크톱 클라이언트. 공식 앱이 DSM 데스크톱 전체를 webview로 띄우는 것과 달리
Chat API만 직접 호출한다.

- Tauri 2 (Rust: 세션 보관, REST 중계, socket.io 실시간) + React 19 + Vite + Tailwind 4 + Tiptap(WYSIWYG 입력창, 전송 시 Synology 마크업으로 변환)
- 기능: 로그인(OTP), 채널 목록·즐겨찾기, 메시지 조회/무한 스크롤, Synology 마크업 서식(툴바·단축키), 이모지 피커·자동완성, 멘션 자동완성,
  파일 업로드(선택·드래그앤드롭·붙여넣기)·다운로드·이미지 뷰어, 스니펫(코드 하이라이트), 반응, 메시지 예약, 투표, 메시지 편집/삭제/고정/북마크,
  게시판(고정·파일·링크·투표, ⌘⇧B), 멤버 패널(⌘⇧M), 채널 설정 모달, 내 컬렉션(북마크·스레드·리마인더·예약), 검색(⌘K, 로컬 FTS5 색인으로 부분 일치 + 서버 검색 병합, 필터·점프), 접히는 사이드바(⌘\), 실시간 수신

공식 클라이언트와 다른 점은 [docs/features.md](docs/features.md), 백로그는 [docs/backlog.md](docs/backlog.md) 참고.

## 설치할 때 "서명 없는 앱" 경고가 뜨면

Chat Viewer는 아직 Apple·Microsoft의 개발자 서명을 받지 않은 앱이라, 설치하거나 처음 실행할 때 운영체제가 경고하거나 막을 수 있습니다. 앱이 손상됐다는 뜻이 아니라 "누가 만든 앱인지 확인해 주는 서명이 없다"는 뜻입니다. 소스 코드는 이 저장소에 공개되어 있으니, 설치 파일은 공식 릴리스 페이지에서만 받아 주세요.

- **macOS**: 앱을 **우클릭 → 열기 → 열기**를 누르면 됩니다. 그래도 막히면 시스템 설정 → 개인정보 보호 및 보안 → "그래도 열기".
- **Windows**: "Windows의 PC 보호" 창에서 **추가 정보 → 실행**을 누릅니다. 내려받은 파일이 막혀 있으면 파일을 우클릭 → 속성 → **차단 해제**를 체크한 뒤 실행합니다.
- **Windows 11의 "스마트 앱 컨트롤"이 켜져 있으면** 서명 없는 앱은 "실행" 버튼 없이 막힙니다. 이 경우 설정 → 개인 정보 및 보안 → Windows 보안 → 앱 및 브라우저 컨트롤 → 스마트 앱 컨트롤 설정에서 끄거나 평가 모드로 두어야 설치할 수 있습니다. Windows 버전에 따라 한 번 끄면 다시 켤 수 없으니 신중하게 정해 주세요.

자세한 설치·제거 방법은 [docs/install.md](https://github.com/presiti/chat-viewer/blob/main/docs/install.md)에 있습니다.

## 개발

```sh
pnpm install
pnpm tauri dev      # Rust 툴체인 필요 (rustup)
pnpm tauri build    # 배포용 .app / .dmg (Windows에서는 -setup.exe)
```

설치·제거와 첫 실행 시 보안 경고 처리는 [docs/install.md](docs/install.md) 참고.

- Rust 빌드는 `src-tauri/.cargo/config.toml`의 `SDKROOT`를 사용한다(이 머신의 베타 SDK 회피용).
- 자체 서명 인증서 NAS: `CHAT_VIEWER_INSECURE=1 pnpm tauri dev`
- 세션(sid/SynoToken)과 OTP 기기 토큰 저장 위치
  - 개발 빌드(`tauri dev`): 앱 데이터 폴더(`~/Library/Application Support/co.duo.chat-viewer/`)의 0600 파일. 개발 바이너리는 빌드마다 서명이 바뀌어 macOS 키체인이 매번 접근을 묻기 때문.
  - 배포 빌드(`tauri build`): OS 자격 증명 저장소(macOS 키체인, Windows 자격 증명 관리자, Linux Secret Service). macOS는 `bundle.macOS.signingIdentity`로 서명하면 최초 1회만 묻는다.

## 구조

```
src-tauri/src/   api.rs(REST) auth.rs(로그인) session.rs(키체인) socket.rs(Engine.IO v3) lib.rs(커맨드)
src/api/         Tauri invoke 래퍼와 타입
src/store/       zustand: session, chat(채널/사용자/메시지)
src/realtime/    Rust 소켓 이벤트 → 스토어 반영
src/components/  Sidebar, MessageList(가상 스크롤), MessageItem, Composer, LoginForm
docs/api.md      캡처한 API 명세
```

## 라이선스

[Apache License 2.0](LICENSE). 누구나 무료로 쓰고 고치고 다시 배포할 수 있습니다. 이 라이선스는 상표권을 허락하지 않으므로 이름("Chat Viewer")과 앱 아이콘을 그대로 쓰는 별도 배포는 허용되지 않습니다.

Chat Viewer는 Synology Chat의 비공식 데스크톱 클라이언트이며 Synology Inc.와 관련이 없습니다. Synology, DSM, Synology Chat은 Synology Inc.의 상표입니다.
