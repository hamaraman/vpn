package com.antigravity.vpnclient;

import com.wireguard.android.backend.Tunnel;

public class MyTunnel implements Tunnel {
    private final String name;

    public MyTunnel(String name) {
        this.name = name;
    }

    @Override
    public String getName() {
        return name;
    }

    @Override
    public void onStateChange(State state) {
        // state can be UP, DOWN, TOGGLING
        System.out.println("WireGuard State changed: " + state);
    }
}
