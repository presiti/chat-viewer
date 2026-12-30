/** Where the whole history lives; the app shows only what is new. */
export const CHANGELOG_URL = "https://github.com/presiti/chat-viewer-releases/blob/main/CHANGELOG.md";
export const RELEASES_URL = "https://github.com/presiti/chat-viewer-releases/releases";

/**
 * The last few releases, newest first: the update popup shows the ones the user skipped (up to 3) and the 정보
 * page shows the running version's entry. Full history: CHANGELOG.md in this repo (copied to the releases repo and
 * each release's notes). With every release add the entry here *and* in CHANGELOG.md, then drop the oldest here.
 */
export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  { version: "0.2.6", date: "2026-12-30", items: [
    "macOS 알림이 Chat Viewer 아이콘과 이름으로 표시되고, 앱이 맨 앞에 있어도 배너가 뜹니다",
    "설정 > 알림에서 소리와 알림 센터 표시를 따로 켜고 끌 수 있고, 알림 소리·알림 센터 테스트 버튼과 시스템 알림 설정 열기 버튼이 있습니다",
    "초대받은 채팅방이 사이드바에 바로 나타나고, 참여 알림 줄에 누가 초대했는지 함께 표시됩니다",
    "스크롤할 때 위에 뜨는 날짜 표시를 누르면 달력이 열려 그 날짜로 이동합니다 (오른쪽 위의 날짜 이동 버튼은 없어졌습니다)",
    "갤러리로 묶인 사진마다 반응을 달 수 있습니다. 사진 칸에 마우스를 올리면 나오는 😊 버튼으로 달고, 반응이 달려도 사진이 갤러리에서 빠지지 않습니다",
    "검색의 날짜 필터, 메시지 예약, 투표 마감 시각 선택이 앱 디자인에 맞춘 달력으로 바뀌었습니다",
    "스니펫과 함께 보낸 설명글이 흐리게 보이던 것을 일반 글자로 보이게 고쳤습니다",
    "내가 보낸 사진·파일 메시지의 ⋯ 메뉴에도 \"편집\"이 생겨, 함께 보낸 글을 고칠 수 있습니다 (채널 메시지와 댓글 모두, 스니펫·.md 같은 텍스트 파일 포함)",
  ] },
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
];
