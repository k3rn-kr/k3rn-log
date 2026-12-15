# k3rn 모바일 앱

이 폴더에서 React Native와 Expo로 만든 Android 앱을 관리합니다. 앱은 기존 블로그 주소 `https://k3rn.c01.kr`를 사용합니다. 휴대폰에서 PC의 MongoDB에 직접 연결하지 않습니다. 포트 4321로 실행하는 기존 블로그 서버 한 개만 있으면 됩니다.

## Android 설치와 업데이트

`releases/k3rn-1.0.1-arm64.apk`를 ARM64 Android 기기에 복사해 설치합니다. Android 7.0 이상을 대상으로 합니다. APK와 서명 파일은 이 저장소에 포함되지 않습니다.

글쓰기와 글 수정 화면에서 **카테고리**를 누르면 미분류, 개발, 일상, 노트와 기존 글에 사용한 분류가 나타납니다. **직접 입력**에서 새 이름을 선택한 뒤 임시 저장하거나 발행하면 다음 글에서도 해당 이름을 고를 수 있습니다.

기존 계정으로 **내 계정**에서 로그인하면 됩니다. 관리자에게는 하단 중앙의 글쓰기 버튼과 글 관리, 프로필과 SNS, 소개 편집, 휴지통 메뉴가 나타납니다. 별도의 모바일 계정은 없습니다. 사용자는 글 읽기와 검색에 로그인할 필요가 없고 댓글 작성에는 로그인이 필요합니다.

- 기본 주소는 [src/model.ts](src/model.ts)에 있습니다. 공개 주소가 유지되면 터널을 복구한 뒤 다시 빌드할 필요가 없습니다.
- 로그인 세션은 기기의 SecureStore에 보관합니다. 로그아웃 시 서버 세션 종료를 요청하고 기기에서 기록을 제거합니다. 앱에는 관리자 아이디와 비밀번호가 포함되지 않습니다.
- 화면 설정은 기기마다 따로 저장합니다. 게시글과 댓글을 앱에 영구 저장하지 않습니다. 홈을 아래로 당기면 새로 불러옵니다.
- 현재 버전의 업데이트용 서명 파일은 프로젝트의 `.toolchain/mobile-android/signing/`에 있습니다. 서명 파일과 암호 파일을 함께 안전하게 백업하고 공유하지 마세요. 새 버전을 배포할 때는 같은 키를 쓰고 앱 버전과 Android versionCode를 높여야 합니다.

## 디자인

[unslop by @heydamir](https://github.com/heydamir/unslop)의 한국어 화면 지침을 적용했습니다. 기존 세로 배너가 첫 화면을 거의 다 채우고 관리자의 글쓰기 진입점이 깊은 문제를 조정했습니다. 웹의 서울 저녁 풍경과 검은 고양이를 그대로 쓰고, 작은 화면에서 프로필과 최근 글이 함께 보이도록 배너 높이와 초점을 조절했습니다. 글이 없으면 운영 중인 블로그 소개의 첫 문단을 보여 줍니다.

탭은 홈, 아카이브, 소개, 내 계정으로 구성합니다. 설정에서 화면 모드, 색조와 배색 9종, 배너, 목록·격자, 동작 줄이기를 조절할 수 있습니다. 배색은 OKLCH로 계산하므로 웹의 Material 색상과 일부 차이가 있습니다. 그림은 기존 프로젝트에서 가져왔습니다. 한글 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9의 세 가지 굵기이고 라이선스는 [assets/LICENSE.txt](assets/LICENSE.txt)에 있습니다.

## 빌드와 검사

Windows에서는 `mobile` 폴더에서 다음 명령을 실행합니다.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run preview
```

미리보기에는 로컬 블로그 서버가 필요합니다. [휴대폰 크기](http://127.0.0.1:4338/phone) 또는 [전체 창](http://127.0.0.1:4338/)에서 확인할 수 있습니다. 미리보기 서버는 로컬 API의 게스트 조회만 전달합니다. 회원 및 관리 기능은 네이티브 앱에서 사용합니다.

이 PC에서 서명한 APK를 다시 만들려면 `mobile`에서 다음 명령을 실행합니다.

```powershell
.\scripts\apk.ps1
```

Windows의 Ninja가 이미 컴파일한 Expo Core 라이브러리의 의존 경로를 다시 읽다가 260자 제한에 걸릴 수 있습니다. 네이티브 의존성이 그대로이고 해당 라이브러리가 정상적으로 생성돼 있을 때에만 `.\scripts\apk.ps1 -ReuseNativeCore`를 쓸 수 있습니다. 네이티브 모듈을 변경했다면 짧은 작업 경로에서 전체 빌드를 다시 실행하세요.

스크립트는 이 PC에 준비한 JDK 17, Android SDK 36, NDK 27.1과 Gradle 캐시를 사용합니다. 다른 개발 PC에서는 Android SDK를 준비한 뒤 `npm run android`를 실행합니다. 네이티브 모듈이나 앱 설정을 변경했다면 Expo prebuild로 생성된 네이티브 프로젝트에도 반영하세요.

## 서버

공개 데이터는 `GET /api/mobile`에서 받아 옵니다. 이 응답은 공개 프로필과 소개, 현재 발행한 글의 Markdown 본문과 메타데이터만 포함합니다. 초안, 숨김 글, 휴지통 글은 제외합니다. 인증과 댓글, 관리자 API는 기존 웹과 같은 서버 로직을 사용합니다. 웹의 쿠키와 앱의 인증 토큰은 따로 처리합니다. 서버 테스트는 저장소 루트에서 `npm.cmd test`로 실행합니다.

휴대폰이 연결되지 않을 때는 PC의 [로컬 API](http://127.0.0.1:4321/api/mobile)와 [공개 API](https://k3rn.c01.kr/api/mobile)를 비교합니다. 로컬에서 응답하지만 공개 주소에서 Cloudflare 오류 1033이 뜬다면 [Cloudflare 안내](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1033/)에 따라 해당 터널의 연결 상태를 확인하세요. 블로그 원본 주소는 `http://127.0.0.1:4321`입니다.
