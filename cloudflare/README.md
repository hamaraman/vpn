# Cloudflare Workers 무료 VPN 노드 구축 가이드

이 가이드는 클라우드 가상 서버(VPS) 대여나 결제 없이, **클라우드플레어의 글로벌 에지 가상 네트워크(Workers)**에 100% 무료 VPN 우회 프록시 노드를 5분 만에 배포하고 연결 정보를 생성하는 과정입니다.

---

## ⚡ 1단계: 나만의 고유 보안 UUID 생성하기

해킹 방지 및 전용 인증용 고유 UUID를 내 컴퓨터에서 생성합니다.
Windows PowerShell 창을 열고 아래 명령어를 입력하여 생성된 UUID 값을 복사해 둡니다.

```powershell
[guid]::NewGuid()
```
*(출력 예시: `e3b2c45f-1492-48f8-b1b6-b5c5bfb554b1`)*

---

## ⚡ 2단계: 클라우드플레어에 서버리스 스크립트 배포하기

1. **[Cloudflare 대시보드](https://dash.cloudflare.com/)**에 로그인합니다. (계정이 없으면 무료 가입)
2. 왼쪽 메뉴에서 **Workers & Pages (또는 개발자 플랫폼)** ➡️ **Overview**를 클릭합니다.
3. **Create Application (애플리케이션 생성)** ➡️ **Create Worker (Worker 생성)** 버튼을 누릅니다.
4. 원하는 이름(예: `my-free-vpn`)을 지정하고 하단의 **Deploy (배포)**를 누릅니다.
5. 배포가 완료되면 우측 상단의 **Edit Code (코드 편집)** 버튼을 누릅니다.
6. 기존 샘플 코드를 모두 지우고, 이 폴더의 [worker.js](file:///C:/Users/qjqmf/.gemini/antigravity-ide/scratch/cross_platform_vpn/cloudflare/worker.js) 코드 전체를 복사하여 붙여넣습니다.
7. 소스코드 상단 `const USER_UUID = '...';` 부분에 **1단계에서 복사해 둔 자신만의 UUID**를 넣고 우측 상단의 **Save and deploy (저장 및 배포)**를 클릭합니다.

이제 나만의 무료 우회 서버 주소가 생겼습니다!
* **접속 주소(Endpoint)**: `https://my-free-vpn.<자신의서브도메인>.workers.dev`

---

## 🖥️ 3단계: 클라이언트 연결 프로필 생성

해당 서버리스 우회 서버에 연결하기 위해 아래 파라미터를 사용하여 VPN 접속 구성을 저장합니다.

* **프로토콜**: `VLESS` (V2Ray / Xray 코어 전용 프로토콜)
* **주소(Host)**: `my-free-vpn.<자신의서브도메인>.workers.dev` (https:// 제외)
* **포트**: `443` (HTTPS 기본 포트)
* **UUID**: 생성해둔 본인의 UUID
* **전송 프로토콜 (Transport)**: `ws` (WebSocket)
* **TLS 설정**: `Enabled` (보안 활성화)
* **경로(Path)**: `/`
