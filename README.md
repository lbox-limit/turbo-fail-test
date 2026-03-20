# wait-on + localhost repro

`wait-on http://localhost:41230`가 GitHub Actions에서 간헐적으로 실패하는지, 그리고 `127.0.0.1`로 바꾸면 안정성이 달라지는지 빠르게 확인하기 위한 실용적인 최소 레포입니다.

이 버전은 복잡한 런처 코드를 없애고 아래 핵심만 남겼습니다.

- `Fastify` 서버 부트스트랩
- `localhost` vs `127.0.0.1` 비교
- `foreground` vs `detached(nohup)` 비교
- `wait-on --verbose` 로그 수집
- 실패 시 서버 로그, `/etc/hosts`, loopback 정보 출력

`caching-for-turbo`가 `localhost:41230`에 Fastify 기반 서버를 띄우고 `listen({ port })`처럼 `host`를 생략할 수 있다는 점을 반영해 서버는 `Fastify` + 기본 `host` 생략 방식으로 구성했습니다. 참고: [`rharkor/caching-for-turbo`](https://github.com/rharkor/caching-for-turbo), [Fastify Server docs](https://fastify.dev/docs/v5.4.x/Reference/Server/)

## 파일

- `package.json`: `fastify`, `wait-on`
- `server.mjs`: 매우 단순한 Fastify 서버
- `.github/workflows/repro-wait-on.yml`: 반복 실험 워크플로우

## 서버

- `PORT`: 기본 `41230`
- `BIND_HOST`: 기본 미설정
- `STARTUP_DELAY_MS`: 기본 `0`
- `/`에 200 JSON 응답

서버 코드는 의도적으로 짧지만, Fastify의 기본 부트스트랩 흐름은 유지합니다.

- `Fastify()` 생성
- 라우트 등록
- `onReady` 훅 실행
- `listen({ port })` 또는 `listen({ host, port })`
- `fastify.addresses()` 로그 출력

## 시나리오

- A: host 생략, wait `http-get://localhost:41230`
- B: host 생략, wait `http-get://127.0.0.1:41230`
- C: bind `localhost`, wait `http-get://localhost:41230`
- D: bind `127.0.0.1`, wait `http-get://localhost:41230`
- E: bind `::1`, wait `http-get://localhost:41230`

각 시나리오마다 아래 두 모드를 둘 다 반복 실행합니다.

- `foreground`
- `detached` (`nohup` 사용)

## 로컬 확인

```bash
npm ci
PORT=41230 node server.mjs > server.log 2>&1 &
npx wait-on --verbose --timeout 5000 http-get://localhost:41230
cat server.log
```

```bash
npm ci
PORT=41230 nohup node server.mjs > server.log 2>&1 < /dev/null &
npx wait-on --verbose --timeout 5000 http-get://127.0.0.1:41230
cat server.log
```

## GitHub Actions 실행

1. 새 GitHub 레포에 push
2. `Actions`에서 `repro-wait-on` 선택
3. `Run workflow` 실행
4. 필요하면 `attempts`, `timeout_ms`, `startup_delay_ms` 조정
5. job 로그와 artifact 확인

## 해석

- `ECONNREFUSED ::1:41230`
  `localhost`가 IPv6 `::1`로 해석됐는데, 서버가 IPv6에 안정적으로 bind 되지 않았거나 실제로는 IPv4 쪽만 열렸을 가능성이 큽니다.

- `127.0.0.1`은 성공하고 `localhost`만 실패
  이름 해석 또는 주소 선택 순서 차이로 보는 게 가장 자연스럽습니다. 특히 host 생략 시 Fastify가 어떤 주소들에 실제 bind 되었는지 `fastify.addresses()` 로그를 같이 봐야 합니다.

- 둘 다 실패
  단순한 `localhost` 문제가 아니라 부팅 지연, bind 실패, 포트 충돌, 프로세스 시작 방식 문제를 더 의심해야 합니다.
