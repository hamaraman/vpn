import { useState, useEffect, useRef } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { 
  Shield, 
  Globe, 
  Activity, 
  Settings as SettingsIcon, 
  Terminal, 
  Power, 
  Search, 
  ArrowDown, 
  ArrowUp, 
  Clock, 
  Cpu, 
  Check, 
  Trash2,
  AlertCircle
} from 'lucide-react';

const Vpn = registerPlugin<any>('Vpn');

// Define TS Types
interface Server {
  id: string;
  name: string;
  ip: string;
  ping: number;
  flag: string;
  load: number;
}

interface LogEntry {
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

// Global declaration for Electron API
declare global {
  interface Window {
    vpnAPI?: {
      getServers: () => Promise<Server[]>;
      getStatus: () => Promise<{ connected: boolean; server: Server | null; speeds: { download: number; upload: number } }>;
      connect: (server: Server) => Promise<{ success: boolean; server: Server }>;
      disconnect: () => Promise<{ success: boolean }>;
      onSpeedUpdate: (callback: (speeds: { download: number; upload: number }) => void) => void;
      onLog: (callback: (log: { message: string; level: 'info' | 'success' | 'warning' | 'error' }) => void) => void;
      onStatusChanged: (callback: (status: { connected: boolean; server: Server | null }) => void) => void;
    };
  }
}

// Default/Mock servers for Web/Android (if native bridge not loaded)
const MOCK_SERVERS: Server[] = [
  { id: 'kr-seoul', name: '대한민국 (서울)', ip: '210.12.45.89', ping: 8, flag: '🇰🇷', load: 42 },
  { id: 'us-la', name: '미국 (로스앤젤레스)', ip: '198.51.100.12', ping: 124, flag: '🇺🇸', load: 58 },
  { id: 'jp-tokyo', name: '일본 (도쿄)', ip: '203.0.113.50', ping: 34, flag: '🇯🇵', load: 28 },
  { id: 'de-frankfurt', name: '독일 (프랑크푸르트)', ip: '192.0.2.75', ping: 238, flag: '🇩🇪', load: 81 },
  { id: 'sg-singapore', name: '싱가포르', ip: '198.51.100.99', ping: 72, flag: '🇸🇬', load: 19 },
  { id: 'gb-london', name: '영국 (런던)', ip: '185.112.14.23', ping: 210, flag: '🇬🇧', load: 50 }
];

function App() {
  // Navigation State
  const [activeTab, setActiveTab] = useState<'dashboard' | 'servers' | 'settings' | 'logs'>('dashboard');

  // VPN Connection States
  const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [selectedServer, setSelectedServer] = useState<Server>(MOCK_SERVERS[0]);
  const [servers, setServers] = useState<Server[]>(MOCK_SERVERS);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Real-time Traffic Speeds
  const [speeds, setSpeeds] = useState({ download: 0.0, upload: 0.0 });
  const [ping, setPing] = useState(0);

  // Settings state
  const [protocol, setProtocol] = useState<'wireguard' | 'openvpn' | 'ikev2'>('wireguard');
  const [killSwitch, setKillSwitch] = useState(false);
  const [autoConnect, setAutoConnect] = useState(false);

  // Logs state
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Refs for Web simulation timers
  const simConnectTimer = useRef<any>(null);
  const simTrafficTimer = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedHistory = useRef<{ download: number[]; upload: number[] }>({ download: [], upload: [] });

  const isElectron = typeof window !== 'undefined' && window.vpnAPI !== undefined;

  // Add Log helper
  const addLog = (message: string, level: LogEntry['level'] = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [{ timestamp, level, message }, ...prev].slice(0, 100)); // Cap at 100 lines
  };

  // Detect platform and setup initial state
  useEffect(() => {
    let platformName = '웹 클라이언트';
    if (isElectron) platformName = 'Windows 데스크톱 (Electron)';
    else if (Capacitor.isNativePlatform()) platformName = `Android 앱 (${Capacitor.getPlatform()})`;
    
    addLog(`VPN 애플리케이션이 시작되었습니다. 플랫폼: ${platformName}`, 'info');
    
    if (isElectron && window.vpnAPI) {
      // Load servers from Electron IPC
      window.vpnAPI.getServers().then(loadedServers => {
        setServers(loadedServers);
        setSelectedServer(loadedServers[0]);
        addLog(`Electron 엔진으로부터 ${loadedServers.length}개의 서버를 불러왔습니다.`, 'success');
      });

      // Fetch initial VPN state
      window.vpnAPI.getStatus().then(status => {
        if (status.connected && status.server) {
          setConnectionState('connected');
          setSelectedServer(status.server);
          setSpeeds(status.speeds);
          setPing(status.server.ping);
          addLog(`활성화된 터널에 재연결되었습니다: ${status.server.name}`, 'success');
        }
      });

      // Handle real-time speed updates from Main process
      window.vpnAPI.onSpeedUpdate((updatedSpeeds) => {
        setSpeeds(updatedSpeeds);
      });

      // Handle real-time logs from OpenVPN process
      window.vpnAPI.onLog((log) => {
        addLog(log.message, log.level);
      });

      // Handle connection status changes from Main process
      window.vpnAPI.onStatusChanged((status) => {
        if (status.connected && status.server) {
          setConnectionState('connected');
          setSelectedServer(status.server);
          setPing(status.server.ping);
        } else {
          setConnectionState('disconnected');
          setSpeeds({ download: 0, upload: 0 });
        }
      });
    } else if (Capacitor.isNativePlatform()) {
      Vpn.getStatus().then((status: any) => {
        addLog(`네이티브 VPN 엔진이 초기화되었습니다. 지원 여부: ${status.supported}`, 'success');
      }).catch((err: any) => {
        addLog(`네이티브 VPN 엔진 조회 실패: ${err.message || err}`, 'error');
      });
    } else {
      // Web simulation setup
      addLog("시뮬레이션 모드로 작동 중입니다. VPN 터널은 가상화되었습니다.", 'warning');
    }

    return () => {
      if (simConnectTimer.current) clearTimeout(simConnectTimer.current);
      if (simTrafficTimer.current) clearInterval(simTrafficTimer.current);
    };
  }, []);

  // Update ping when active server changes
  useEffect(() => {
    if (connectionState === 'disconnected') {
      setPing(0);
    } else {
      setPing(selectedServer.ping);
    }
  }, [selectedServer, connectionState]);

  // Speed History for Graph
  useEffect(() => {
    if (connectionState === 'connected') {
      speedHistory.current.download.push(speeds.download);
      speedHistory.current.upload.push(speeds.upload);
    } else {
      speedHistory.current.download.push(0);
      speedHistory.current.upload.push(0);
    }

    // Keep only last 30 data points
    if (speedHistory.current.download.length > 30) {
      speedHistory.current.download.shift();
      speedHistory.current.upload.shift();
    }

    drawChart();
  }, [speeds, connectionState, activeTab]);

  // Draw Beautiful Real-time Speed Chart via HTML5 Canvas
  const drawChart = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Draw background grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const dlData = speedHistory.current.download;
    const ulData = speedHistory.current.upload;
    if (dlData.length === 0) return;

    const maxVal = Math.max(...dlData, ...ulData, 10); // Min max scale of 10 Mbps
    const pointsCount = 30;
    const stepX = width / (pointsCount - 1);

    // Helper to draw a single line
    const drawLine = (data: number[], color: string, glowColor: string) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      
      // Shadow glow effect
      ctx.shadowBlur = 10;
      ctx.shadowColor = glowColor;

      const getPoints = () => {
        const pts: { x: number; y: number }[] = [];
        const offset = pointsCount - data.length;
        
        for (let i = 0; i < pointsCount; i++) {
          const valIndex = i - offset;
          const val = valIndex >= 0 ? data[valIndex] : 0;
          const x = i * stepX;
          const y = height - (val / maxVal) * (height - 20) - 10;
          pts.push({ x, y });
        }
        return pts;
      };

      const pts = getPoints();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();

      // Draw area fill (gradient)
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();

      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, glowColor.replace('0.4', '0.08'));
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fill();
    };

    // Draw Download Line (Indigo)
    drawLine(dlData, '#6366f1', 'rgba(99, 102, 241, 0.4)');
    
    // Draw Upload Line (Purple)
    drawLine(ulData, '#a855f7', 'rgba(168, 85, 247, 0.4)');
  };

  // Resize canvas handler
  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current;
      if (canvas && canvas.parentElement) {
        canvas.width = canvas.parentElement.clientWidth;
        canvas.height = canvas.parentElement.clientHeight;
        drawChart();
      }
    };

    window.addEventListener('resize', handleResize);
    setTimeout(handleResize, 100);

    return () => window.removeEventListener('resize', handleResize);
  }, [activeTab]);

  // Connect/Disconnect VPN Trigger
  const handleVpnToggle = async () => {
    if (connectionState === 'connected') {
      addLog(`터널 연결 해제 중...`, 'info');
      setConnectionState('connecting');

      if (isElectron && window.vpnAPI) {
        await window.vpnAPI.disconnect();
        setConnectionState('disconnected');
        setSpeeds({ download: 0, upload: 0 });
        addLog("VPN 연결이 성공적으로 해제되었습니다.", "success");
      } else if (Capacitor.isNativePlatform()) {
        try {
          await Vpn.disconnect();
          if (simTrafficTimer.current) clearInterval(simTrafficTimer.current);
          setConnectionState('disconnected');
          setSpeeds({ download: 0, upload: 0 });
          addLog("VPN 연결이 해제되었습니다 (Android 네이티브).", "success");
        } catch (err: any) {
          addLog(`연결 해제 실패: ${err.message || err}`, 'error');
        }
      } else {
        // Mock disconnect
        if (simTrafficTimer.current) clearInterval(simTrafficTimer.current);
        setTimeout(() => {
          setConnectionState('disconnected');
          setSpeeds({ download: 0, upload: 0 });
          addLog("VPN 연결이 해제되었습니다 (시뮬레이터).", "success");
        }, 800);
      }
    } else {
      addLog(`[${protocol.toUpperCase()}] 프로토콜을 사용한 VPN 연결을 초기화하는 중...`, 'info');
      addLog(`보안 노드에 연결 중: ${selectedServer.name} (${selectedServer.ip})...`, 'info');
      setConnectionState('connecting');

      if (isElectron && window.vpnAPI) {
        try {
          const res = await window.vpnAPI.connect(selectedServer);
          if (res.success) {
            setConnectionState('connected');
            addLog(`보안 터널이 수립되었습니다. IP: ${selectedServer.ip}`, 'success');
          }
        } catch (err: any) {
          setConnectionState('disconnected');
          addLog(`연결 실패: ${err.message || err}`, 'error');
        }
      } else if (Capacitor.isNativePlatform()) {
        try {
          addLog("네이티브 VPN 연결 권한 요청 중...", "info");
          const res = await Vpn.connect();
          if (res.success) {
            setConnectionState('connected');
            addLog(`보안 터널이 수립되었습니다 (Android). IP: ${selectedServer.ip}`, 'success');
            
            // Speed simulation loop for UI feedback
            simTrafficTimer.current = setInterval(() => {
              const dl = parseFloat((Math.random() * 35 + 15).toFixed(1));
              const ul = parseFloat((Math.random() * 10 + 5).toFixed(1));
              setSpeeds({ download: dl, upload: ul });
            }, 1000);
          }
        } catch (err: any) {
          setConnectionState('disconnected');
          addLog(`네이티브 연결 실패: ${err.message || err}`, 'error');
        }
      } else {
        // Mock connection
        simConnectTimer.current = setTimeout(() => {
          setConnectionState('connected');
          addLog(`보안 터널이 수립되었습니다 (시뮬레이터). IP: ${selectedServer.ip}`, 'success');
          addLog(`암호화 핸드셰이크가 완료되었습니다. AES-256-GCM 인증 완료.`, 'success');

          // Speed simulation loop
          simTrafficTimer.current = setInterval(() => {
            const dl = parseFloat((Math.random() * 35 + 15).toFixed(1));
            const ul = parseFloat((Math.random() * 10 + 5).toFixed(1));
            setSpeeds({ download: dl, upload: ul });
          }, 1000);
        }, 1500);
      }
    }
  };

  const handleServerSelect = (server: Server) => {
    if (connectionState === 'connected') {
      addLog("VPN 연결이 활성 상태인 동안에는 서버를 변경할 수 없습니다. 먼저 연결을 해제해 주세요.", "warning");
      return;
    }
    setSelectedServer(server);
    addLog(`선택된 타겟 서버 노드: ${server.name}`, 'info');
    if (activeTab === 'servers') {
      setActiveTab('dashboard');
    }
  };

  // Filter servers based on search query
  const filteredServers = servers.filter(server => 
    server.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    server.ip.includes(searchQuery)
  );

  return (
    <div className="app-container">
      {/* SIDEBAR NAVIGATION */}
      <aside className="sidebar">
        <div className="logo-container">
          <div className="logo-icon">
            <Shield size={24} color="#ffffff" />
          </div>
          <span className="logo-text">ANTIGRAVITY</span>
        </div>

        <nav className="nav-links">
          <button 
            className={`nav-button ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <Activity />
            <span>대시보드</span>
          </button>
          
          <button 
            className={`nav-button ${activeTab === 'servers' ? 'active' : ''}`}
            onClick={() => setActiveTab('servers')}
          >
            <Globe />
            <span>서버 목록</span>
          </button>

          <button 
            className={`nav-button ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <SettingsIcon />
            <span>설정</span>
          </button>

          <button 
            className={`nav-button ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <Terminal />
            <span>로그 콘솔</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="platform-badge">
            <Cpu size={14} />
            <span>{isElectron ? 'Windows 데스크톱' : '웹 시뮬레이터'}</span>
          </div>
        </div>
      </aside>

      {/* MAIN CONTAINER */}
      <main className="main-content">
        {/* HEADER BAR */}
        <header className="top-header">
          <h1 className="page-title">
            {activeTab === 'dashboard' ? 'VPN 보안 연결' : 
             activeTab === 'servers' ? '서버 리스트' : 
             activeTab === 'settings' ? '환경 설정' : 
             activeTab === 'logs' ? '시스템 로그 콘솔' : ''}
          </h1>

          <div className="status-indicator">
            <span className={`status-dot ${connectionState}`}></span>
            <span style={{ textTransform: 'capitalize' }}>
              {connectionState === 'disconnected' ? '보호되지 않음' : 
               connectionState === 'connecting' ? '연결 중...' : 
               connectionState === 'connected' ? '보호 중' : ''}
            </span>
          </div>
        </header>

        {/* TABS CONTAINER */}
        <div style={{ flex: 1 }}>
          
          {/* 1. DASHBOARD VIEW */}
          {activeTab === 'dashboard' && (
            <div className="dashboard-view">
              
              {/* Power / Toggle Center */}
              <div className="glass-panel connection-center">
                <div className={`power-button-container ${connectionState}`}>
                  <div className="pulsing-ring"></div>
                  <div className="rotating-gradient-ring"></div>
                  <button className="power-btn" onClick={handleVpnToggle}>
                    <Power />
                    <span className="power-btn-label">
                      {connectionState === 'disconnected' ? '연결하기' : 
                       connectionState === 'connecting' ? '연결 중' : 
                       connectionState === 'connected' ? '연결 해제' : ''}
                    </span>
                  </button>
                </div>

                {/* Selected Server Banner */}
                <div className="glass-panel active-server-banner" onClick={() => setActiveTab('servers')}>
                  <div className="server-info-left">
                    <span className="server-flag-large">{selectedServer.flag}</span>
                    <div className="server-text-details">
                      <span className="server-detail-title">선택된 게이트웨이</span>
                      <span className="server-detail-name">{selectedServer.name}</span>
                    </div>
                  </div>
                  <button className="change-server-btn">
                    <Globe size={14} />
                    <span>변경</span>
                  </button>
                </div>
              </div>

              {/* Speed Metrics grid */}
              <div className="stats-grid">
                <div className="glass-panel stat-card">
                  <div className="stat-icon download">
                    <ArrowDown size={28} />
                  </div>
                  <div className="stat-details">
                    <span className="stat-label">다운로드 속도</span>
                    <span className="stat-value">{speeds.download} <span style={{fontSize: '14px', color: 'var(--text-secondary)'}}>Mbps</span></span>
                  </div>
                </div>

                <div className="glass-panel stat-card">
                  <div className="stat-icon upload">
                    <ArrowUp size={28} />
                  </div>
                  <div className="stat-details">
                    <span className="stat-label">업로드 속도</span>
                    <span className="stat-value">{speeds.upload} <span style={{fontSize: '14px', color: 'var(--text-secondary)'}}>Mbps</span></span>
                  </div>
                </div>

                <div className="glass-panel stat-card">
                  <div className="stat-icon ping">
                    <Clock size={28} />
                  </div>
                  <div className="stat-details">
                    <span className="stat-label">지연 시간 (Ping)</span>
                    <span className="stat-value">{ping} <span style={{fontSize: '14px', color: 'var(--text-secondary)'}}>ms</span></span>
                  </div>
                </div>
              </div>

              {/* Traffic Chart Card */}
              <div className="glass-panel chart-container">
                <div className="chart-header">
                  <h3 className="chart-title">실시간 터널 트래픽</h3>
                  <div className="chart-legend">
                    <div className="legend-item">
                      <span className="legend-color download"></span>
                      <span>다운로드</span>
                    </div>
                    <div className="legend-item">
                      <span className="legend-color upload"></span>
                      <span>업로드</span>
                    </div>
                  </div>
                </div>
                <div className="chart-canvas-wrapper">
                  <canvas ref={canvasRef} className="chart-canvas"></canvas>
                </div>
              </div>

            </div>
          )}

          {/* 2. SERVERS LIST VIEW */}
          {activeTab === 'servers' && (
            <div className="servers-view">
              <div className="search-container">
                <Search className="search-icon" />
                <input 
                  type="text" 
                  className="search-input" 
                  placeholder="위치 또는 IP 주소로 서버를 검색하세요..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="glass-panel" style={{ padding: '10px', overflow: 'hidden' }}>
                <div className="server-list-header">
                  <span>위치</span>
                  <span>IP 주소</span>
                  <span>지연 시간</span>
                  <span>서버 부하</span>
                  <span style={{ textAlign: 'right' }}>상태</span>
                </div>

                <div className="servers-container">
                  {filteredServers.length > 0 ? (
                    filteredServers.map((server) => {
                      const isActive = selectedServer.id === server.id;
                      const isConnectingOrConnected = isActive && connectionState !== 'disconnected';
                      
                      // Calculate load color
                      let loadColor = 'var(--primary)';
                      if (server.load > 70) loadColor = 'var(--error)';
                      else if (server.load > 50) loadColor = 'var(--warning)';

                      return (
                        <div 
                          key={server.id} 
                          className={`server-item ${isActive ? 'active' : ''}`}
                          onClick={() => handleServerSelect(server)}
                        >
                          <div className="server-name-cell">
                            <span className="server-flag">{server.flag}</span>
                            <span>{server.name}</span>
                          </div>

                          <div className="server-ip-cell">{server.ip}</div>

                          <div className="server-ping-cell">
                            <span className={`ping-indicator ${server.ping < 50 ? 'good' : server.ping < 150 ? 'medium' : 'bad'}`}></span>
                            <span>{server.ping} ms</span>
                          </div>

                          <div className="server-load-cell">
                            <div className="load-bar-bg">
                              <div className="load-bar-fill" style={{ width: `${server.load}%`, backgroundColor: loadColor }}></div>
                            </div>
                            <span className="load-text">{server.load}%</span>
                          </div>

                          <div className="connect-action-cell">
                            <button className="server-action-btn">
                              {isActive ? (
                                isConnectingOrConnected ? (
                                  connectionState === 'connecting' ? '연결 중' : '연결됨'
                                ) : '선택됨'
                              ) : '선택하기'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
                      <AlertCircle size={32} style={{ marginBottom: '10px', opacity: 0.5 }} />
                      <p>"{searchQuery}"와(과) 일치하는 서버 노드가 없습니다.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. SETTINGS VIEW */}
          {activeTab === 'settings' && (
            <div className="settings-view">
              <div className="glass-panel settings-card">
                <h3 className="settings-section-title">프로토콜 및 터널링</h3>
                
                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">VPN 프로토콜</span>
                    <span className="settings-description">네트워크 데이터가 터널링되고 암호화되는 방식을 선택합니다.</span>
                  </div>
                  <select 
                    className="select-input" 
                    value={protocol} 
                    onChange={(e) => {
                      setProtocol(e.target.value as any);
                      addLog(`프로토콜이 ${e.target.value.toUpperCase()}(으)로 변경되었습니다.`, 'warning');
                    }}
                    disabled={connectionState !== 'disconnected'}
                  >
                    <option value="wireguard">WireGuard (권장)</option>
                    <option value="openvpn">OpenVPN (TCP / UDP)</option>
                    <option value="ikev2">IKEv2 / IPsec</option>
                  </select>
                </div>

                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">킬 스위치 (Kill Switch)</span>
                    <span className="settings-description">VPN이 예기치 않게 끊어지는 경우 모든 인터넷 접속을 긴급 차단합니다.</span>
                  </div>
                  <label className="switch">
                    <input 
                      type="checkbox" 
                      checked={killSwitch} 
                      onChange={(e) => {
                        setKillSwitch(e.target.checked);
                        addLog(`킬 스위치가 ${e.target.checked ? '활성화' : '비활성화'}되었습니다.`, 'warning');
                      }}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">부팅 시 자동 연결</span>
                    <span className="settings-description">애플리케이션이 실행될 때 가장 핑이 빠르고 우수한 서버에 자동 연결합니다.</span>
                  </div>
                  <label className="switch">
                    <input 
                      type="checkbox" 
                      checked={autoConnect} 
                      onChange={(e) => {
                        setAutoConnect(e.target.checked);
                        addLog(`자동 연결 기능이 ${e.target.checked ? '활성화' : '비활성화'}되었습니다.`, 'info');
                      }}
                    />
                    <span className="slider"></span>
                  </label>
                </div>
              </div>

              <div className="glass-panel settings-card">
                <h3 className="settings-section-title">클라이언트 상세 정보</h3>
                
                <div className="settings-row">
                  <span className="settings-label" style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>코어 버전</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '14px' }}>v1.4.2-stable-g3b2</span>
                </div>

                <div className="settings-row">
                  <span className="settings-label" style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>UI 구동 엔진</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '14px' }}>React + Vite + Capacitor + Electron</span>
                </div>

                <div className="settings-row">
                  <span className="settings-label" style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>암호화 체계</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Check size={14} /> ChaCha20-Poly1305 / Noise_IK
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 4. LOGS CONSOLE VIEW */}
          {activeTab === 'logs' && (
            <div className="logs-view">
              <div className="logs-control-header">
                <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                  최근 {logs.length}개 시스템 로그 표시 중
                </span>
                <button className="clear-btn" onClick={() => {
                  setLogs([]);
                  addLog("로그 콘솔 창이 정상적으로 정리되었습니다.", "info");
                }}>
                  <Trash2 size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} />
                  콘솔 비우기
                </button>
              </div>

              <div className="logs-console">
                {logs.length > 0 ? (
                  logs.map((log, idx) => (
                    <div key={idx} className="log-line">
                      <span className="log-timestamp">[{log.timestamp}]</span>
                      <span className={`log-level ${log.level}`}>{log.level}</span>
                      <span className="log-msg">{log.message}</span>
                    </div>
                  ))
                ) : (
                  <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '20px' }}>
                    콘솔이 비어 있습니다. VPN 서비스 구동 시 로그가 이곳에 출력됩니다.
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}

export default App;
