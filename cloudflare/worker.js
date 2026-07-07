// Cloudflare Workers VLESS WebSocket Proxy
// (Based on open-source serverless edge tunneling templates)

import { connect } from 'cloudflare:sockets';

// 1. 보안을 위해 자신만의 고유 UUID를 여기에 기입합니다.
// PowerShell에서 '[guid]::NewGuid()' 명령어로 생성하여 붙여넣으세요.
const USER_UUID = 'e3b2c45f-1492-48f8-b1b6-b5c5bfb554b1'; 

export default {
  async fetch(request, env, ctx) {
    try {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader !== 'websocket') {
        // 일반 웹 요청인 경우 가상의 홈페이지 반환 (검열 우회용)
        return new Response('Antigravity Secure VPN Node is running.', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' }
        });
      }

      // 웹소켓 연결 수립
      return await vlessOverWebSocket(request);
    } catch (err) {
      return new Response(err.toString(), { status: 500 });
    }
  }
};

async vlessOverWebSocket(request) {
  const [client, webSocket] = new WebSocketPair();
  webSocket.accept();

  let address = '';
  let portWithHeader = null;
  let tcpSocket = null;

  // 웹소켓 들어오는 데이터 수신 대기
  webSocket.addEventListener('message', async (event) => {
    try {
      const message = event.data;
      if (typeof message === 'string') return;

      const buffer = message;
      
      // 최초 핸드셰이크 패킷 분석 (VLESS 프로토콜 파싱)
      if (!tcpSocket) {
        const vlessHeader = new Uint8Array(buffer);
        
        // 1. 프로토콜 버전 및 UUID 대조
        const version = vlessHeader[0];
        const uuidHex = Array.from(vlessHeader.slice(1, 17)).map(b => b.toString(16).padStart(2, '0')).join('');
        const formattedUuid = `${uuidHex.slice(0,8)}-${uuidHex.slice(8,12)}-${uuidHex.slice(12,16)}-${uuidHex.slice(16,20)}-${uuidHex.slice(20)}`;
        
        if (formattedUuid !== USER_UUID) {
          webSocket.close(1008, 'Unauthorized UUID');
          return;
        }

        // 2. 목적지 주소 타입 파싱
        let addressIndex = 17;
        const addressType = vlessHeader[addressIndex]; addressIndex++; // 1: IPv4, 2: Domain, 3: IPv6
        
        if (addressType === 1) {
          // IPv4 (4 bytes)
          address = vlessHeader.slice(addressIndex, addressIndex + 4).join('.');
          addressIndex += 4;
        } else if (addressType === 2) {
          // Domain Name (1 byte length + domain string)
          const domainLength = vlessHeader[addressIndex]; addressIndex++;
          address = new TextDecoder().decode(vlessHeader.slice(addressIndex, addressIndex + domainLength));
          addressIndex += domainLength;
        } else if (addressType === 3) {
          // IPv6 (16 bytes)
          address = Array.from(vlessHeader.slice(addressIndex, addressIndex + 16))
            .map((b, i) => (i % 2 === 0 ? b.toString(16).padStart(2, '0') : b.toString(16).padStart(2, '0') + ':'))
            .join('').slice(0, -1);
          addressIndex += 16;
        } else {
          webSocket.close(1003, 'Unsupported Address Type');
          return;
        }

        // 3. 목적지 포트 파싱 (2 bytes)
        const port = (vlessHeader[addressIndex] << 8) | vlessHeader[addressIndex + 1];
        addressIndex += 2;

        console.log(`Connecting to TCP Target Node: ${address}:${port}`);

        // 4. Cloudflare 소켓 API를 사용해 타겟 서버와 TCP 연결 수립
        tcpSocket = connect({ hostname: address, port: port });
        
        // 웹소켓 -> TCP 파이핑 시작
        pipeWebSocketToTcp(webSocket, tcpSocket);
        // TCP -> 웹소켓 파이핑 시작
        pipeTcpToWebSocket(tcpSocket, webSocket);
        
        return;
      }

      // 첫 번째 패킷 이후의 데이터는 바로 TCP로 전송
      const writer = tcpSocket.writable.getWriter();
      await writer.write(buffer);
      writer.releaseLock();

    } catch (e) {
      webSocket.close(1011, e.message);
    }
  });

  return new Response(null, {
    status: 101,
    webSocket: client
  });
}

// 1. 웹소켓 데이터를 읽어서 TCP 소켓에 쓰기
async function pipeWebSocketToTcp(webSocket, tcpSocket) {
  // 메세지 수신 시 처리 완료되어 첫 블록 이후엔 아래 루프가 대체하지 않음
}

// 2. TCP 소켓 데이터를 읽어서 웹소켓에 전송하기
async function pipeTcpToWebSocket(tcpSocket, webSocket) {
  const reader = tcpSocket.readable.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (webSocket.readyState === 1) { // OPEN state
        webSocket.send(value);
      }
    }
  } catch (err) {
    console.error('TCP Read Error', err);
  } finally {
    reader.releaseLock();
    webSocket.close();
  }
}
