const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');

let mainWindow;
let isConnected = false;
let currentServer = null;
let trafficTimer = null;
let downloadSpeed = 0;
let uploadSpeed = 0;

// VPN Engine Process reference (Xray)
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

function enableWindowsProxy() {
  if (process.platform === 'win32') {
    exec('reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 1 /f', (err) => {
      if (err) console.error('Failed to enable registry proxy', err);
    });
    exec('reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /t REG_SZ /d "127.0.0.1:10809" /f', (err) => {
      if (err) console.error('Failed to set registry proxy server', err);
    });
    sendLog('Windows 시스템 웹 프록시 활성화 완료 (127.0.0.1:10809)', 'success');
  }
}

function disableWindowsProxy() {
  if (process.platform === 'win32') {
    exec('reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 0 /f', (err) => {
      if (err) console.error('Failed to disable registry proxy', err);
    });
    sendLog('Windows 시스템 웹 프록시 비활성화 완료', 'warning');
  }
}

function cleanupVpn() {
  disableWindowsProxy();

  if (trafficTimer) {
    clearInterval(trafficTimer);
    trafficTimer = null;
  }
  
  if (vpnProcess) {
    sendLog('VPN 연결 엔진(Xray) 프로세스 종료 중...', 'warning');
    try {
      if (process.platform === 'win32') {
        // Force kill tree on Windows to ensure xray.exe child drops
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
  const devExe = path.join(__dirname, '../resources/bin/xray.exe');
  const prodExe = path.join(process.resourcesPath, 'resources/bin/xray.exe');
  
  // Shim scripts
  const devBat = path.join(__dirname, '../resources/bin/xray_shim.bat');
  const prodBat = path.join(process.resourcesPath, 'resources/bin/xray_shim.bat');

  if (fs.existsSync(prodExe)) {
    sendLog(`패키징된 Xray 코어 바이너리를 찾았습니다: ${prodExe}`, 'success');
    return { cmd: prodExe, args: [], isBat: false };
  } else if (fs.existsSync(devExe)) {
    sendLog(`로컬 Xray 코어 바이너리를 찾았습니다: ${devExe}`, 'success');
    return { cmd: devExe, args: [], isBat: false };
  } 
  
  // Fallback to simulation batch script
  const activeBat = fs.existsSync(prodBat) ? prodBat : devBat;
  sendLog(`[경고] xray.exe를 찾지 못했습니다. 시뮬레이션 Xray 코어 쉼(Shim)으로 대체합니다: ${activeBat}`, 'warning');
  return { cmd: 'cmd.exe', args: ['/c', activeBat], isBat: true };
}

// Fetch template config path
function getConfigPath() {
  const devConfig = path.join(__dirname, '../resources/config/xray_config.json');
  const prodConfig = path.join(process.resourcesPath, 'resources/config/xray_config.json');
  return fs.existsSync(prodConfig) ? prodConfig : devConfig;
}

// IPC Handlers
ipcMain.handle('vpn:get-servers', async () => {
  return [
    { id: 'kr-seoul', name: '대한민국 (서울)', ip: 'vpn.wpslvj560.workers.dev', ping: 12, flag: '🇰🇷', load: 10 },
    { id: 'us-la', name: '미국 (로스앤젤레스)', ip: 'vpn.wpslvj560.workers.dev', ping: 130, flag: '🇺🇸', load: 15 },
    { id: 'jp-tokyo', name: '일본 (도쿄)', ip: 'vpn.wpslvj560.workers.dev', ping: 38, flag: '🇯🇵', load: 8 },
    { id: 'de-frankfurt', name: '독일 (프랑크푸르트)', ip: 'vpn.wpslvj560.workers.dev', ping: 250, flag: '🇩🇪', load: 20 },
    { id: 'sg-singapore', name: '싱가포르', ip: 'vpn.wpslvj560.workers.dev', ping: 80, flag: '🇸🇬', load: 5 }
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
        execArgs.push('-c');
        execArgs.push(configPath);
        sendLog(`엔진 실행 중: "${execCmd} -c ${configPath}"`, 'info');
      } else {
        sendLog(`시뮬레이션 엔진 실행 중: "${execCmd} ${execArgs.join(' ')}"`, 'info');
      }

      // Spawn Xray process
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
              sendLog('VLESS WebSocket 터널 수립 성공! 시스템 웹 프록시를 연동합니다...', 'success');
              
              // Enable registry system proxy
              enableWindowsProxy();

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
