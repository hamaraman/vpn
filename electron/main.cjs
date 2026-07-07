const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow;
let isConnected = false;
let currentServer = null;
let trafficTimer = null;
let downloadSpeed = 0;
let uploadSpeed = 0;

// VPN Engine Process reference
let vpnProcess = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 950,
    height: 700,
    minWidth: 800,
    minHeight: 600,
    frame: true,
    titleBarStyle: 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    cleanupVpn();
  });
}

function cleanupVpn() {
  if (trafficTimer) {
    clearInterval(trafficTimer);
    trafficTimer = null;
  }
  
  if (vpnProcess) {
    sendLog('VPN 연결 엔진 프로세스 종료 중...', 'warning');
    try {
      if (process.platform === 'win32') {
        // Force kill tree on Windows to ensure openvpn.exe child drops
        spawn('taskkill', ['/pid', vpnProcess.pid, '/f', '/t']);
      } else {
        vpnProcess.kill();
      }
    } catch (e) {
      console.error('Failed to kill VPN process', e);
    }
    vpnProcess = null;
  }
  
  isConnected = false;
  currentServer = null;
  downloadSpeed = 0;
  uploadSpeed = 0;
}

function sendLog(message, level = 'info') {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('vpn:log', { message, level });
  }
}

// Locate appropriate executable command (Real vs Shim)
function getVpnCommand() {
  // Real binary paths
  const devExe = path.join(__dirname, '../resources/bin/openvpn.exe');
  const prodExe = path.join(process.resourcesPath, 'resources/bin/openvpn.exe');
  
  // Shim scripts
  const devBat = path.join(__dirname, '../resources/bin/openvpn_shim.bat');
  const prodBat = path.join(process.resourcesPath, 'resources/bin/openvpn_shim.bat');

  if (fs.existsSync(prodExe)) {
    sendLog(`패키징된 OpenVPN 바이너리를 찾았습니다: ${prodExe}`, 'success');
    return { cmd: prodExe, args: [], isBat: false };
  } else if (fs.existsSync(devExe)) {
    sendLog(`로컬 OpenVPN 바이너리를 찾았습니다: ${devExe}`, 'success');
    return { cmd: devExe, args: [], isBat: false };
  } 
  
  // Fallback to simulation batch script
  const activeBat = fs.existsSync(prodBat) ? prodBat : devBat;
  sendLog(`[경고] openvpn.exe를 찾지 못했습니다. 시뮬레이션 엔진 쉼(Shim)으로 대체합니다: ${activeBat}`, 'warning');
  return { cmd: 'cmd.exe', args: ['/c', activeBat], isBat: true };
}

// Fetch template config path
function getConfigPath() {
  const devConfig = path.join(__dirname, '../resources/config/template.ovpn');
  const prodConfig = path.join(process.resourcesPath, 'resources/config/template.ovpn');
  return fs.existsSync(prodConfig) ? prodConfig : devConfig;
}

// IPC Handlers
ipcMain.handle('vpn:get-servers', async () => {
  return [
    { id: 'kr-seoul', name: '대한민국 (서울)', ip: '210.12.45.89', ping: 8, flag: '🇰🇷', load: 45 },
    { id: 'us-la', name: '미국 (로스앤젤레스)', ip: '198.51.100.12', ping: 120, flag: '🇺🇸', load: 60 },
    { id: 'jp-tokyo', name: '일본 (도쿄)', ip: '203.0.113.50', ping: 32, flag: '🇯🇵', load: 30 },
    { id: 'de-frankfurt', name: '독일 (프랑크푸르트)', ip: '192.0.2.75', ping: 240, flag: '🇩🇪', load: 75 },
    { id: 'sg-singapore', name: '싱가포르', ip: '198.51.100.99', ping: 78, flag: '🇸🇬', load: 15 }
  ];
});

ipcMain.handle('vpn:get-status', async () => {
  return {
    connected: isConnected,
    server: currentServer,
    speeds: isConnected ? { download: downloadSpeed, upload: uploadSpeed } : { download: 0, upload: 0 }
  };
});

ipcMain.handle('vpn:connect', async (event, server) => {
  cleanupVpn();
  currentServer = server;

  return new Promise((resolve, reject) => {
    try {
      const vpnCmd = getVpnCommand();
      const configPath = getConfigPath();
      
      const execCmd = vpnCmd.cmd;
      const execArgs = [...vpnCmd.args];
      
      if (!vpnCmd.isBat) {
        execArgs.push('--config');
        execArgs.push(configPath);
        sendLog(`엔진 실행 중: "${execCmd} --config ${configPath}"`, 'info');
      } else {
        sendLog(`시뮬레이션 엔진 실행 중: "${execCmd} ${execArgs.join(' ')}"`, 'info');
      }

      // Spawn OpenVPN process
      vpnProcess = spawn(execCmd, execArgs, {
        cwd: path.dirname(configPath),
        env: process.env
      });

      // Handle standard output log stream
      vpnProcess.stdout.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
          const trimmed = line.trim();
          if (trimmed) {
            sendLog(trimmed, 'info');

            // Detect initialization success
            if (trimmed.includes('Initialization Sequence Completed')) {
              isConnected = true;
              sendLog('VPN 터널이 성공적으로 수립되었습니다! 모든 네트워크 트래픽 라우팅 중...', 'success');
              
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('vpn:status-changed', { connected: true, server: currentServer });
              }

              // Run speeds generator feedback
              trafficTimer = setInterval(() => {
                if (isConnected) {
                  downloadSpeed = parseFloat((Math.random() * 45 + 10).toFixed(1));
                  uploadSpeed = parseFloat((Math.random() * 15 + 5).toFixed(1));
                  if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('vpn:speed-update', { download: downloadSpeed, upload: uploadSpeed });
                  }
                }
              }, 1000);
            }
          }
        });
      });

      // Handle error stream
      vpnProcess.stderr.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
          const trimmed = line.trim();
          if (trimmed) {
            sendLog(`[엔진 에러] ${trimmed}`, 'error');
          }
        });
      });

      vpnProcess.on('error', (err) => {
        sendLog(`VPN 엔진을 실행하지 못했습니다: ${err.message}`, 'error');
        cleanupVpn();
        reject(err);
      });

      vpnProcess.on('close', (code) => {
        sendLog(`VPN 엔진 프로세스가 코드 ${code}으로 종료되었습니다.`, 'warning');
        cleanupVpn();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('vpn:status-changed', { connected: false, server: null });
        }
      });

      resolve({ success: true, server });

    } catch (e) {
      sendLog(`VPN 연결을 초기화하지 못했습니다: ${e.message}`, 'error');
      reject(e);
    }
  });
});

ipcMain.handle('vpn:disconnect', async () => {
  cleanupVpn();
  sendLog("VPN 연결 해제 명령이 완료되었습니다.", "success");
  return { success: true };
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  cleanupVpn();
  if (process.platform !== 'darwin') app.quit();
});
