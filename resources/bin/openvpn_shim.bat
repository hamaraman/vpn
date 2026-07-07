@echo off
echo OpenVPN 2.6.5 x86_64-w64-mingw32 [SSL (OpenSSL)] [LZO] [LZ4] [PKCS11] [MH/RECVDA] [AEAD]
echo WARNING: this configuration may result in redirection of active gateway.
echo Outgoing Control Channel Authentication: Using 256 bit message hash 'SHA256' for HMAC authentication
echo Incoming Control Channel Authentication: Using 256 bit message hash 'SHA256' for HMAC authentication
echo LZO compression initializing
echo Control Channel MTU parms [ L:1621 D:1212 EF:38 EB:406 ET:0 EL:3 ]
echo Data Channel MTU parms [ L:1621 D:1621 EF:0 EB:406 ET:0 EL:3 ]
echo Local Options String (md5): '5f342f2167d4e339b67484dfdb7d59b2'
echo Expected Remote Options String (md5): '5f342f2167d4e339b67484dfdb7d59b2'
echo TCP/UDP: Preserving newly allocated local port 0
echo Socket Buffers: R=[65536->65536] S=[65536->65536]
echo Attempting to establish TCP connection with [AF_INET]127.0.0.1:1194 [nonblock]
timeout /t 1 >nil
echo TCP connection established with [AF_INET]127.0.0.1:1194
echo TCPv4_CLIENT link local: (not bound)
echo TCPv4_CLIENT link remote: [AF_INET]127.0.0.1:1194
echo TLS: Initial handshake successful, session token: a28e9cfb39ab2
echo VERIFY OK: depth=1, C=KR, O=Antigravity, CN=Antigravity-CA
echo VERIFY OK: depth=0, C=KR, O=Antigravity, CN=server
echo Outgoing Data Channel: Cipher 'AES-256-GCM' initialized with 256 bit key
echo Incoming Data Channel: Cipher 'AES-256-GCM' initialized with 256 bit key
echo interactive service msg_channel=0
echo ROUTE_ALLOWED: 0.0.0.0/0 via gateway
echo open_tun
echo tap-windows6 driver v9.21.2 found
echo TUN/TAP device open_tun opened: \\.\Object\TapAdapter01
echo do_ifconfig, tt->did_ifconfig_setup=1
echo management_interface_open
echo ROUTE: default_gateway=192.168.0.1
echo Initialization Sequence Completed

:loop
timeout /t 1 >nil
goto loop
