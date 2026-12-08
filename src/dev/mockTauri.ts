/**
 * Dev-only: lets `pnpm dev` run in a plain browser (open http://localhost:1420/?mock) with fixture data,
 * so layout and theme work can be checked without a NAS or the Tauri shell. Never bundled into release builds
 * (main.tsx imports it only when `import.meta.env.DEV`).
 */
export {};

const now = Date.now();
const min = 60_000;

const ch = (id: number, name: string, type: string, extra: Record<string, unknown> = {}) => ({
  channel_id: id, name, type, purpose: "", is_joined: true, is_star: false, encrypted: false,
  unread: 0, unread_comment: 0, unread_mention: 0, unread_mention_comment: 0, unread_thread: {},
  last_post_at: now - id * 5 * min, last_view_at: now - id * 5 * min, total_member_count: 4, creator_id: 1, create_at: now - 86_400_000 * 30,
  ...extra,
});

const CHANNELS = [
  ch(1, "일반", "public", { is_star: true, unread: 3 }),
  ch(2, "개발", "private", { unread: 5, unread_mention: 1 }),
  ch(3, "디자인", "public", { unread: 2, preferences: { notification_mute: true } }),
  ch(4, "공지", "public"),
  ch(5, "", "anonymous", { members: [1, 2], unread: 1 }),
  ch(6, "", "anonymous", { members: [1, 3] }),
  ch(7, "", "synobot", { members: [1] }), // 내 공간
];

const USERS = [
  { user_id: 1, username: "duo", nickname: "듀오", avatar_version: 0, type: "human", deleted: false, is_disabled: false, status: "online" },
  { user_id: 2, username: "minji", nickname: "민지", avatar_version: 0, type: "human", deleted: false, is_disabled: false, status: "online" },
  { user_id: 3, username: "junho", nickname: "준호", avatar_version: 0, type: "human", deleted: false, is_disabled: false, status: "offline" },
  { user_id: 4, username: "soyeon", nickname: "소연", avatar_version: 0, type: "human", deleted: false, is_disabled: false, status: "offline" },
];

const post = (id: number, by: number, message: string, ago: number, extra: Record<string, unknown> = {}) => ({
  post_id: id, channel_id: 1, creator_id: by, create_at: now - ago * min, update_at: 0, delete_at: 0, message, type: "normal",
  thread_id: 0, comment_count: 0, reactions: [], mentions: [], hashtags: [], ...extra,
});

const POSTS = [
  post(101, 2, "오늘 배포 일정 확인 부탁드려요", 95),
  post(102, 3, "네, 4시쯤 가능합니다. 테스트 서버는 이미 올려 뒀어요", 92),
  post(103, 1, "좋아요. *릴리즈 노트*는 제가 정리할게요", 88),
  post(104, 2, "다크 모드 사이드바 구분이 좀 약하다는 얘기가 있었는데 확인해 볼 수 있을까요?", 40),
  post(105, 4, "```\nconst theme = { accent: '#8aa4ff' };\n```", 22),
  post(106, 1, "확인했습니다. 채널 선택 색도 같이 보겠습니다", 6),
];

// 첨부 표시 확인용: 사진·파일 답글과 스니펫(md·코드).
const file = (name: string, extra: Record<string, unknown> = {}) => ({ type: "file", file_props: { name, size: 2048, type: name.split(".").pop(), is_image: false, is_snippet: false, ...extra } });
const SNIPPETS: Record<number, string> = {
  107: "# 배포 점검표\n\n- [x] 빌드\n- [ ] 확인\n\n| 항목 | 값 |\n|---|---|\n| 버전 | 0.2.5 |\n",
  108: Array.from({ length: 60 }, (_, i) => `const line${i} = ${i};`).join("\n"),
};
POSTS[1] = { ...POSTS[1], comment_count: 2 };
POSTS.push(
  post(107, 2, "", 4, file("checklist.md", { is_snippet: true, snippet_preview: SNIPPETS[107].slice(0, 40) })),
  post(108, 3, "", 3, file("sample.ts", { is_snippet: true, snippet_preview: SNIPPETS[108].split("\n").slice(0, 5).join("\n") })),
);
const REPLIES = [
  post(201, 3, "화면 캡처 올려요", 80, { thread_id: 102, reactions: [{ sticker_name: "thumbsup", user_ids: [1] }], ...file("screen.png", { is_image: true, image: { width: 320, height: 180 } }) }),
  post(202, 4, "", 70, { thread_id: 102, ...file("report.pdf") }),
];
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#4a7bd0"/><text x="160" y="98" font-size="22" fill="#fff" text-anchor="middle">screen.png</text></svg>')}`;

function apiCall(api: string, method: string, params?: Record<string, unknown>): unknown {
  switch (`${api}.${method}`) {
    case "SYNO.Chat.Channel.list": return { channels: CHANNELS };
    case "SYNO.Chat.User.list": return { users: USERS };
    case "SYNO.Chat.Misc.ntp": return { time: Date.now() };
    case "SYNO.Chat.Post.list": return { posts: params?.thread_id ? REPLIES : POSTS };
    case "SYNO.Chat.Post.Snippet.get": return SNIPPETS[Number(params?.post_id)] ?? "";
    case "SYNO.Chat.Post.create": return post(Date.now(), 1, String(params?.message ?? ""), 0, { channel_id: Number(params?.channel_id), thread_id: Number(params?.thread_id ?? 0) });
    default: return {};
  }
}

async function invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  switch (cmd) {
    case "restore_session": return { host: "https://nas.example", user_id: 1, is_admin: false, current_time: Date.now() };
    case "api_call": return apiCall(String(args?.api), String(args?.method), args?.params as Record<string, unknown>);
    case "api_compound": {
      const reqs = (args?.requests as { api: string; method: string; version: number }[]) ?? [];
      return { has_fail: false, result: reqs.map((r) => ({ ...r, success: true, data: { user_ids: [1, 2, 3, 4] } })) };
    }
    case "media_url": return args?.api === "SYNO.Chat.Post.File" ? PICTURE : "";
    default: return null; // sockets, plugins, window calls: no-ops
  }
}

let nextCb = 1;
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  invoke,
  transformCallback: (cb?: (v: unknown) => void) => { const id = nextCb++; (window as unknown as Record<string, unknown>)[`_cb${id}`] = cb; return id; },
  unregisterCallback: () => undefined,
  convertFileSrc: (p: string) => p,
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
};
