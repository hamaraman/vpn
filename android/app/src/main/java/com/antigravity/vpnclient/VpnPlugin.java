package com.antigravity.vpnclient;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.VpnService;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.wireguard.android.backend.GoBackend;
import com.wireguard.android.backend.Tunnel;
import com.wireguard.config.Config;
import com.wireguard.config.InetNetwork;
import com.wireguard.config.Interface;
import com.wireguard.config.Peer;

@CapacitorPlugin(name = "Vpn")
public class VpnPlugin extends Plugin {
    private static final String TAG = "VpnPlugin";
    private static final int VPN_REQUEST_CODE = 0xCAF;

    private GoBackend backend;
    private MyTunnel tunnel;

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void connect(PluginCall call) {
        Context context = getContext();
        
        // Prepare VPN (requests permission if not already granted)
        Intent intent = VpnService.prepare(context);
        if (intent != null) {
            // Save call and request permission from the user
            startActivityForResult(call, intent, VPN_REQUEST_CODE);
        } else {
            // Permission already granted, start WireGuard tunnel
            boolean success = startWireGuardTunnel();
            JSObject ret = new JSObject();
            ret.put("success", success);
            if (success) {
                call.resolve(ret);
            } else {
                call.reject("Failed to initialize WireGuard backend");
            }
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        boolean success = stopWireGuardTunnel();
        JSObject ret = new JSObject();
        ret.put("success", success);
        call.resolve(ret);
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        
        PluginCall savedCall = getSavedCall();
        if (savedCall == null) return;

        if (requestCode == VPN_REQUEST_CODE) {
            if (resultCode == Activity.RESULT_OK) {
                // User approved, start WireGuard tunnel
                boolean success = startWireGuardTunnel();
                JSObject ret = new JSObject();
                ret.put("success", success);
                if (success) {
                    savedCall.resolve(ret);
                } else {
                    savedCall.reject("Failed to initialize WireGuard backend");
                }
            } else {
                savedCall.reject("VPN permission denied by user");
            }
        }
    }

    private boolean startWireGuardTunnel() {
        try {
            Context context = getContext();
            if (backend == null) {
                backend = new GoBackend(context);
            }
            if (tunnel == null) {
                tunnel = new MyTunnel("AntigravityVpn");
            }

            Log.i(TAG, "Starting WireGuard userspace tunnel...");

            // Template keys & parameters
            // (In production, these are retrieved from server configs)
            String clientPrivateKey = "eB8B+WlK4M/nK5rLhVqQZ7y8w0XlB/v1nL7J/8Nl2m8="; 
            String serverPublicKey = "q3b2XlB8B+WlK4M/nK5rLhVqQZ7y8w0XlB/v1nL7J=";
            String serverEndpoint = "127.0.0.1:51820";
            String allowedIps = "0.0.0.0/0";
            String clientAddress = "10.0.0.2/32";

            // Build WireGuard Interface
            Interface.Builder interfaceBuilder = new Interface.Builder();
            interfaceBuilder.addAddress(InetNetwork.parse(clientAddress));
            interfaceBuilder.parsePrivateKey(clientPrivateKey);

            // Build Peer Connection
            Peer.Builder peerBuilder = new Peer.Builder();
            peerBuilder.addAllowedIp(InetNetwork.parse(allowedIps));
            peerBuilder.parsePublicKey(serverPublicKey);
            peerBuilder.parseEndpoint(serverEndpoint);

            // Combine into unified Config
            Config config = new Config.Builder()
                    .setInterface(interfaceBuilder.build())
                    .addPeer(peerBuilder.build())
                    .build();

            // Fire up tunnel using official GoBackend wrapper
            backend.setState(tunnel, Tunnel.State.UP, config);
            Log.i(TAG, "WireGuard Tunnel is UP");
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Failed to start WireGuard Tunnel", e);
            return false;
        }
    }

    private boolean stopWireGuardTunnel() {
        try {
            if (backend != null && tunnel != null) {
                Log.i(TAG, "Stopping WireGuard tunnel...");
                backend.setState(tunnel, Tunnel.State.DOWN, null);
                Log.i(TAG, "WireGuard Tunnel is DOWN");
            }
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Failed to stop WireGuard Tunnel", e);
            return false;
        }
    }
}
