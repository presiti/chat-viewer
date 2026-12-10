/** Where the whole history lives; the app shows only what is new. */
export const CHANGELOG_URL = "https://github.com/presiti/chat-viewer-releases/blob/main/CHANGELOG.md";
export const RELEASES_URL = "https://github.com/presiti/chat-viewer-releases/releases";

/**
 * The last few releases, newest first: the update popup shows the ones the user skipped (up to 3) and the 정보
 * page shows the running version's entry. Full history: CHANGELOG.md in this repo (copied to the releases repo and
 * each release's notes). With every release add the entry here *and* in CHANGELOG.md, then drop the oldest here.
 */
export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  { version: "0.2.5", date: "2026-12-10", items: [
    "큰 파일을 올리거나 받을 때 1~2분이 지나면 끊기던 시간 제한을 없앴습니다. 전송에 실패하면 이유를 알려 주고, 쓴 글과 첨부를 입력창에 돌려놓습니다",
    "전송 목록과 기록: 진행률·속도·남은 시간을 보여 주고, 지난 전송을 30일 동안 따로 볼 수 있습니다",
    "새 창에서 열기: 채팅방 하나만 담은 작은 창으로 엽니다(최대 6개). 다른 창 위에 계속 띄울지는 설정 > 모양에서 고릅니다",
    "답글에서 사진·파일·스니펫을 보내고, 복사·전달·북마크·편집·삭제를 할 수 있습니다",
    "사이드바 자동 숨김이 생겼고, 채널 탭 바를 기본으로 켭니다. 아이콘만 있는 사이드바에도 채팅방 찾기 버튼이 있습니다",
    "스니펫과 Markdown 전체 보기를 큰 창으로 보고, 스니펫 복사는 전체 내용을 복사합니다",
    "버튼 설명이 마우스를 올리면 바로 뜨고, 즐겨찾기 별표가 제목 앞으로 갔습니다",
    "전달한 메시지가 바로 보이고 해당 대화방으로 이동할 수 있습니다. 프로필 사진이 없는 사용자는 이니셜로 보입니다",
  ] },
  { version: "0.2.4", date: "2026-12-04", items: [
    "내 공간은 다이렉트 메시지에 그대로 두고, 정렬·맨 위 고정·즐겨찾기는 다른 대화방과 똑같이 동작합니다 (항상 맨 위에 붙어 있던 동작 제거)",
  ] },
  { version: "0.2.3", date: "2026-12-01", items: [
    "메시지·댓글·사진 삭제, 채널 나가기·보관 등의 확인 창에서 답하기 전에 작업이 실행되던 문제 수정 (이제 확인을 눌러야 실행됩니다)",
    "[ 나 { 로 시작하는 메시지가 잘리던 문제 수정 (예: [1] 안건 정리가 [1]로 저장되던 현상)",
    "NAS가 잠시 바쁠 때 나던 전송 실패(서버 오류 코드 117)를 자동으로 다시 시도합니다 (중복 전송 없이)",
    "Markdown 문서 뷰어: .md 첨부를 \"문서로 보기\"로 표·체크박스·코드 블록·mermaid 도표까지 렌더링해 봅니다",
  ] },
];
