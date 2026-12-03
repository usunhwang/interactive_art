# 방명록 연결 안내

구현은 완료되어 있으며, 아래 설정을 마치고 배포하면 실제 저장이 시작됩니다. 별도 서버 없이 GitHub Pages → Supabase로 직접 연결합니다. Supabase 계정 설정과 실제 프로젝트 저장 테스트는 아직 수행하지 않았습니다.

## 1. 방명록 테이블 만들기

1. [Supabase Dashboard](https://supabase.com/dashboard)에서 생성해 둔 프로젝트를 엽니다.
2. 왼쪽 **SQL Editor → New query**를 엽니다.
3. 이 프로젝트의 `supabase/guestbook.sql` 파일 전체를 복사하여 붙여넣고 **Run**을 누릅니다.
4. **Table Editor**에서 `guestbook_entries` 테이블이 생성되었는지 확인합니다. 열은 `id`, `name`, `message`, `created_at`입니다.

SQL에는 테이블, 입력 길이 제한, RLS 보안 정책, Realtime publication 등록이 모두 들어 있습니다. 방문자는 읽기와 이름·내용 작성만 가능하고, 수정·삭제나 작성 시각·ID 지정은 불가능합니다. SQL은 다시 실행할 수 있습니다. 같은 이름의 기존 테이블이 이미 있었다면 먼저 그 구조가 위와 같은지 확인해주세요.

## 2. 프로젝트 URL과 공개 키 확인

1. 프로젝트의 **Connect** 또는 **Settings → API / Data API**에서 Project URL(`https://….supabase.co`)을 복사합니다.
2. **Settings → API Keys**에서 **Publishable key**(`sb_publishable_…`)를 복사합니다. 기존 프로젝트의 `anon` 공개 키도 지원합니다.
3. **Secret key(`sb_secret_…`) 또는 `service_role` 키는 절대 넣지 마세요.** 이 웹사이트의 `VITE_` 값은 빌드되어 방문자에게 공개됩니다. Publishable key는 공개 사용을 위한 키이며 실제 접근 권한은 앞 단계의 RLS가 제한합니다.

## 3. GitHub 배포 변수 등록

GitHub의 `interactive_art` 저장소에서 **Settings → Secrets and variables → Actions → Variables → New repository variable**로 다음 두 개를 추가합니다. Secrets 탭이 아닌 **Variables** 탭입니다.

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | 앞에서 복사한 프로젝트 URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 앞에서 복사한 Publishable key 또는 anon 키 |

기존 `.github/workflows/deploy.yml`에 위 변수를 빌드로 전달하도록 반영했습니다. 키를 변경하면 다시 빌드·배포해야 적용됩니다. 변수 미설정 상태에서는 사이트는 열리지만 방명록 작성은 비활성화됩니다.

## 4. 로컬에서 먼저 확인하기 (선택)

1. 프로젝트 루트의 `.env.example`을 복사하여 `.env.local` 파일을 만듭니다.
2. 두 예시 값을 실제 URL과 공개 키로 바꿉니다. `.env.local`은 Git에서 제외됩니다.
3. 터미널에서 실행합니다.

```sh
npm install
npm run build
npm run preview
```

4. `http://localhost:4173/interactive_art/guestbook.html`에 접속합니다. 이 방식은 기존 개발용 HTTPS 인증서 없이도 확인할 수 있습니다.
5. 값을 수정했다면 빌드와 미리보기를 다시 실행합니다. 기존 `npm run dev`를 이용한다면 환경 변수 변경 후 개발 서버를 재시작합니다.

## 5. GitHub Pages 배포

1. 변경 파일을 커밋하여 기존 저장소의 `main` 브랜치로 푸시합니다. `.env.local`은 커밋하지 않습니다.
2. GitHub **Actions → Deploy to GitHub Pages**에서 성공 여부를 확인합니다.
3. 이미 최신 코드를 푸시한 뒤 변수를 추가한 경우 **Run workflow**로 새 배포를 실행합니다.
4. 메인 주소 `https://usunhwang.github.io/interactive_art/`의 우상단 **방명록** 버튼을 누릅니다.
5. 직접 주소는 `https://usunhwang.github.io/interactive_art/guestbook.html`입니다. HTML 파일을 따로 빌드하므로 직접 접속과 새로고침이 가능합니다.

이 작업에서는 Git 커밋·푸시나 실제 배포를 실행하지 않았습니다.

## 6. 실제 연결 확인

1. 방명록 페이지에서 이름과 내용을 적고 **작성하기**를 누릅니다.
2. 저장 완료 안내와 함께 새 포스트잇이 맨 앞에 나타나는지 확인합니다.
3. 페이지를 새로고침해도 글이 남아 있는지 확인합니다.
4. 다른 브라우저 또는 시크릿 창에서도 같은 페이지를 열고, 한 창에서 작성한 글이 다른 창에 자동으로 나타나는지 확인합니다.
5. Supabase **Table Editor → guestbook_entries**에도 행이 추가되는지 확인합니다.
6. 이름 30자·내용 500자 제한, 공백만 입력 시 안내, 긴 문장 줄바꿈, 모바일 화면을 확인합니다. 30개씩 불러오고 **이전 방명록 더 보기**로 과거 글을 조회합니다.

## 문제가 생기면

| 증상 | 확인할 사항 |
| --- | --- |
| 연결 준비 안내만 보임 | GitHub Variables 두 값, 철자와 공개 키 종류를 확인하고 재배포합니다. 로컬은 `.env.local` 저장 후 다시 빌드합니다. |
| 조회·저장 실패 | 프로젝트가 활성 상태인지, URL과 키가 같은 프로젝트인지, SQL이 오류 없이 실행되었는지 확인합니다. |
| 저장은 되지만 다른 창에 바로 안 나타남 | Database의 Publications/Replication 설정에서 `supabase_realtime`에 `guestbook_entries`가 포함되어 있는지 확인합니다. 제공 SQL을 다시 실행해도 됩니다. |
| 네트워크 오류 후 저장 여부가 불분명 | 입력은 유지됩니다. **새로고침**으로 이미 등록되었는지 확인하고 다시 작성합니다. |
| 새 배포가 반영되지 않음 | Actions 성공 여부를 확인하고 브라우저를 강력 새로고침합니다. |

## 운영 시 알아둘 점

로그인 없는 공개 방명록입니다. 모든 방문자가 이름과 내용을 볼 수 있고, 작성자 신원 확인이나 서버 측 도배 제한은 포함하지 않았습니다. 작성 중 버튼 비활성화는 중복 클릭 방지용입니다. 관리자는 Supabase Table Editor에서 부적절한 글을 삭제할 수 있으며, 삭제된 글은 방문자가 페이지를 다시 열거나 새로고침하면 사라집니다. 화면 안의 **새로고침** 버튼은 새 글을 추가 조회합니다.

공식 문서: [공개 API 키](https://supabase.com/docs/guides/getting-started/api-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Realtime Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes).
