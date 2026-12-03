package com.nextgenmix.controller;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "NextGenUdp";

    private volatile DatagramSocket udpSocket;
    private volatile boolean listening = false;
    private ExecutorService sendExecutor;
    private Thread listenerThread;
    private WifiManager.MulticastLock multicastLock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep tablet screen awake during live mixing
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        sendExecutor = Executors.newSingleThreadExecutor();
        acquireMulticastLock();
        ensureSocket();

        WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new UdpBridge(), "NativeUdp");
        startListener(webView);
    }

    private void acquireMulticastLock() {
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                multicastLock = wifi.createMulticastLock("NextGenMixOscDiscovery");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "MulticastLock unavailable: " + e.getMessage());
        }
    }

    private synchronized DatagramSocket ensureSocket() {
        if (udpSocket == null || udpSocket.isClosed()) {
            try {
                DatagramSocket s = new DatagramSocket();
                s.setBroadcast(true);
                s.setReuseAddress(true);
                s.setReceiveBufferSize(65536);
                s.setSendBufferSize(65536);
                udpSocket = s;
            } catch (Exception e) {
                Log.e(TAG, "Failed to open UDP socket", e);
            }
        }
        return udpSocket;
    }

    private void startListener(WebView webView) {
        if (listening) return;
        listening = true;
        listenerThread = new Thread(() -> {
            byte[] buf = new byte[8192];
            while (listening) {
                DatagramSocket sock = ensureSocket();
                if (sock == null) {
                    try { Thread.sleep(250); } catch (InterruptedException ignored) { break; }
                    continue;
                }
                try {
                    DatagramPacket packet = new DatagramPacket(buf, buf.length);
                    sock.receive(packet);
                    int len = packet.getLength();
                    if (len <= 0) continue;
                    String b64 = Base64.encodeToString(packet.getData(), 0, len, Base64.NO_WRAP);
                    String senderIp = packet.getAddress() != null ? packet.getAddress().getHostAddress() : "";
                    int senderPort = packet.getPort();
                    final String js = "window.onNativeOscPacket && window.onNativeOscPacket('"
                            + b64 + "','" + senderIp + "'," + senderPort + ");";
                    runOnUiThread(() -> webView.evaluateJavascript(js, null));
                } catch (Exception e) {
                    if (listening) {
                        Log.w(TAG, "UDP receive interrupted: " + e.getMessage());
                    }
                }
            }
        }, "NextGen-UDP-RX");
        listenerThread.setDaemon(true);
        listenerThread.start();
    }

    private Set<InetAddress> collectBroadcastTargets() {
        Set<InetAddress> targets = new HashSet<>();
        try {
            targets.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) {}
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    InetAddress addr = ia.getAddress();
                    InetAddress bcast = ia.getBroadcast();
                    if (addr instanceof Inet4Address && bcast != null) {
                        targets.add(bcast);
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Broadcast enumeration failed: " + e.getMessage());
        }
        return targets;
    }

    public class UdpBridge {
        @JavascriptInterface
        public boolean isReady() {
            return udpSocket != null && !udpSocket.isClosed();
        }

        @JavascriptInterface
        public void sendBase64(final String host, final int port, final String base64Data) {
            if (sendExecutor == null || sendExecutor.isShutdown()) return;
            sendExecutor.execute(() -> {
                try {
                    DatagramSocket sock = ensureSocket();
                    if (sock == null) return;
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    InetAddress addr = InetAddress.getByName(host);
                    DatagramPacket packet = new DatagramPacket(bytes, bytes.length, addr, port);
                    sock.send(packet);
                } catch (Exception e) {
                    Log.w(TAG, "UDP send failed to " + host + ":" + port + " -> " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void broadcastBase64(final int port, final String base64Data) {
            if (sendExecutor == null || sendExecutor.isShutdown()) return;
            sendExecutor.execute(() -> {
                try {
                    DatagramSocket sock = ensureSocket();
                    if (sock == null) return;
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    for (InetAddress target : collectBroadcastTargets()) {
                        try {
                            DatagramPacket packet = new DatagramPacket(bytes, bytes.length, target, port);
                            sock.send(packet);
                        } catch (Exception ignored) {}
                    }
                } catch (Exception e) {
                    Log.w(TAG, "UDP broadcast failed: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }

    @Override
    public void onDestroy() {
        listening = false;
        if (sendExecutor != null) {
            sendExecutor.shutdownNow();
        }
        if (udpSocket != null && !udpSocket.isClosed()) {
            udpSocket.close();
        }
        if (multicastLock != null && multicastLock.isHeld()) {
            try { multicastLock.release(); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}
