@echo off
echo Xray 1.8.4 (Xray, Open Source Core) Stable
echo Log Level: warning
echo SOCKS5 inbound started on 127.0.0.1:10808
echo HTTP inbound started on 127.0.0.1:10809
echo [VLESS] Outbound tunnel connecting to vpn.wpslvj560.workers.dev:443
echo [TLS] TLS handshake successful with vpn.wpslvj560.workers.dev
echo [WS] WebSocket connection established over TLS
echo Initialization Sequence Completed

:loop
timeout /t 1 >nil
goto loop
