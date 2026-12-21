package com.nextgenmix.controller;

import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "NextGenUdp";
    private static final String LIC_PREFS = "ngmix_license_v1";
    private static final String LIC_KEY_TOKEN = "token";
    private static final String LIC_KEY_LAST_SEEN = "last_seen_ms";

    // NextGen Mix ECDSA P-256 Public Key (SPKI DER Base64) — Gizli anahtar sadece geliştiricide!
    private static final String PUBLIC_KEY_SPKI_B64 =
            "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEb9eVqQhy7MTHAZ1IUQr6U7DNNGAHbfP4Z4dybcj9BlfnrdSfvDFzRbWtpJp2mvwo1IhOjFFHVaZXwC2LIb9dHA==";

    private volatile DatagramSocket udpSocket;
    private volatile boolean listening = false;
    private ExecutorService sendExecutor;
    private Thread listenerThread;
    private WifiManager.MulticastLock multicastLock;
    private WifiManager.WifiLock wifiLock;

    // TCP MIDI köprüsü (Allen & Heath Qu-24 / dLive — port 51325)
    private volatile Socket tcpSocket;
    private volatile boolean tcpConnected = false;
    private ExecutorService tcpSendExecutor;
    private Thread tcpReaderThread;

    // Qu-24 Native eşlikçi TCP köprüsü (port 51326 — Canlı RTA / Metre Handshake & AMM)
    private volatile Socket auxTcpSocket;
    private volatile boolean auxTcpConnected = false;
    private ExecutorService auxTcpSendExecutor;
    private Thread auxTcpReaderThread;

    // [GEÇİCİ GELİŞTİRİCİ] Qu-24 Protokol Kazıma Sihirbazı Çift Yönlü TCP Proxy (port 51325)
    private volatile ServerSocket proxyServerSocket;
    private volatile Socket proxyClientSocket;
    private volatile Socket proxyUpstreamSocket;
    private volatile boolean proxyRunning = false;
    private volatile String proxyTargetHost = "";
    private volatile int proxyListenPort = 51325;
    private volatile int proxyTargetPort = 51325;
    private volatile String proxyClientAddr = "";
    private Thread proxyAcceptThread;

    // Qu-24 yüksek hızlı UDP metre akışı için 30Hz hız sınırlayıcı (WebView yük koruması)
    private volatile long lastQu23Ms = 0L;
    private volatile long lastQu24Ms = 0L;
    private volatile long lastQu28Ms = 0L;
    private volatile boolean appInBackground = false;
    private volatile String volumeKeyMode = "block";
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback wifiNetworkCallback;

    private WebView appWebView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep tablet/phone screen awake & edge-to-edge immersive fullscreen during live mixing
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enableImmersiveFullscreen();
        getWindow().getDecorView().post(this::enableImmersiveFullscreen);
        getWindow().getDecorView().postDelayed(this::enableImmersiveFullscreen, 250);

        sendExecutor = Executors.newSingleThreadExecutor();
        tcpSendExecutor = Executors.newSingleThreadExecutor();
        auxTcpSendExecutor = Executors.newSingleThreadExecutor();
        acquireWifiLocks();
        ensureSocket();

        WebView webView = getBridge().getWebView();
        appWebView = webView;
        webView.getSettings().setTextZoom(100);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new UdpBridge(), "NativeUdp");
        webView.addJavascriptInterface(new TcpBridge(), "NativeTcp");
        webView.addJavascriptInterface(new LicenseBridge(), "NativeLicense");
        FileBridge fileBridge = new FileBridge();
        webView.addJavascriptInterface(fileBridge, "NativeFile");
        webView.addJavascriptInterface(fileBridge, "NativeFiles");
        webView.addJavascriptInterface(new AppBridge(), "NativeApp");
        webView.addJavascriptInterface(new TcpProxyBridge(), "NativeTcpProxy");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                final WebView wv = appWebView;
                if (wv != null) {
                    runOnUiThread(() -> wv.evaluateJavascript("window.handleNativeBack && window.handleNativeBack();", null));
                }
            }
        });

        registerStageWifiBinding();
        startListener(webView);
    }

    @Override
    public void onPause() {
        appInBackground = true;
        final WebView wv = appWebView;
        if (wv != null) {
            runOnUiThread(() -> wv.evaluateJavascript("window.onNativeAppPause && window.onNativeAppPause();", null));
        }
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        appInBackground = false;
        enableImmersiveFullscreen();
        getWindow().getDecorView().post(this::enableImmersiveFullscreen);
        acquireWifiLocks();
        final WebView wv = appWebView;
        if (wv != null) {
            runOnUiThread(() -> wv.evaluateJavascript("window.onNativeAppResume && window.onNativeAppResume();", null));
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null) {
            int keyCode = event.getKeyCode();
            if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
                String mode = volumeKeyMode;
                if (!"system".equals(mode)) {
                    if ("fader".equals(mode) && event.getAction() == KeyEvent.ACTION_DOWN) {
                        final int dir = (keyCode == KeyEvent.KEYCODE_VOLUME_UP) ? 1 : -1;
                        final WebView wv = appWebView;
                        if (wv != null) {
                            runOnUiThread(() -> wv.evaluateJavascript(
                                    "window.onNativeVolumeKey && window.onNativeVolumeKey(" + dir + ");", null));
                        }
                    }
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void emitWifiChanged(final boolean connected) {
        final WebView wv = appWebView;
        if (wv == null) return;
        runOnUiThread(() -> wv.evaluateJavascript(
                "window.onNativeWifiChanged && window.onNativeWifiChanged(" + connected + ");", null));
    }

    private void registerStageWifiBinding() {
        try {
            connectivityManager = (ConnectivityManager) getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (connectivityManager == null) return;
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .build();
            wifiNetworkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    try {
                        if (connectivityManager != null) {
                            connectivityManager.bindProcessToNetwork(network);
                        }
                    } catch (Exception e) {
                        Log.w(TAG, "bindProcessToNetwork failed: " + e.getMessage());
                    }
                    if (sendExecutor != null && !sendExecutor.isShutdown()) {
                        sendExecutor.execute(() -> {
                            acquireWifiLocks();
                            rebindUdpSocket();
                        });
                    }
                    emitWifiChanged(true);
                }

                @Override
                public void onLost(Network network) {
                    try {
                        if (connectivityManager != null) {
                            connectivityManager.bindProcessToNetwork(null);
                        }
                    } catch (Exception ignored) {}
                    emitWifiChanged(false);
                }
            };
            connectivityManager.registerNetworkCallback(req, wifiNetworkCallback);
        } catch (Exception e) {
            Log.w(TAG, "Stage Wi-Fi network callback unavailable: " + e.getMessage());
        }
    }

    private void unregisterStageWifiBinding() {
        try {
            if (connectivityManager != null && wifiNetworkCallback != null) {
                connectivityManager.unregisterNetworkCallback(wifiNetworkCallback);
            }
        } catch (Exception ignored) {}
        try {
            if (connectivityManager != null) {
                connectivityManager.bindProcessToNetwork(null);
            }
        } catch (Exception ignored) {}
        wifiNetworkCallback = null;
    }

    @SuppressWarnings("deprecation")
    private void enableImmersiveFullscreen() {
        try {
            Window window = getWindow();
            if (window == null) return;

            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                        : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
            }

            View decorView = window.getDecorView();
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
            if (controller != null) {
                controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                decorView.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "Immersive fullscreen setup failed: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void acquireWifiLocks() {
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                if (multicastLock == null) {
                    multicastLock = wifi.createMulticastLock("NextGenMixOscDiscovery");
                    multicastLock.setReferenceCounted(false);
                }
                if (!multicastLock.isHeld()) multicastLock.acquire();

                if (wifiLock == null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wifi.createWifiLock(mode, "NextGenMixLiveAudio");
                    wifiLock.setReferenceCounted(false);
                }
                if (!wifiLock.isHeld()) wifiLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "WiFi locks unavailable: " + e.getMessage());
        }
    }

    private synchronized void rebindUdpSocket() {
        DatagramSocket old = udpSocket;
        udpSocket = null;
        if (old != null && !old.isClosed()) {
            try { old.close(); } catch (Exception ignored) {}
        }
        ensureSocket();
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
                    // Uygulama arka plandayken görsel metre/RTA paketlerini Java katmanında sessizce atla (pil koruması)
                    if (appInBackground) {
                        boolean isQuMeter = (buf[0] & 0xFF) == 0x7F;
                        boolean isOscMeter = len >= 7
                                && buf[0] == '/' && buf[1] == 'm' && buf[2] == 'e'
                                && buf[3] == 't' && buf[4] == 'e' && buf[5] == 'r' && buf[6] == 's';
                        if (isQuMeter || isOscMeter) continue;
                    }
                    // Qu-24 ikili UDP metre/RTA/AMM akışı (0x7F): UI thread'i boğmadan pürüzsüz hızla besle
                    if (len >= 4 && (buf[0] & 0xFF) == 0x7F) {
                        int pType = buf[1] & 0xFF;
                        long nowMs = System.currentTimeMillis();
                        if (pType == 0x23) {
                            if (nowMs - lastQu23Ms < 65L) continue;
                            lastQu23Ms = nowMs;
                        } else if (pType == 0x24) {
                            if (nowMs - lastQu24Ms < 80L) continue;
                            lastQu24Ms = nowMs;
                        } else if (pType == 0x28) {
                            if (nowMs - lastQu28Ms < 100L) continue;
                            lastQu28Ms = nowMs;
                        } else {
                            continue;
                        }
                    }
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

    /** 64-byte IEEE P1363 (r || s) ECDSA imzasını tüm Android sürümlerinin tanıdığı ASN.1 DER biçimine çevirir */
    private static byte[] raw64ToDer(byte[] rs) {
        if (rs == null || rs.length != 64) return null;
        byte[] r = encodeDerInt(rs, 0, 32);
        byte[] s = encodeDerInt(rs, 32, 32);
        ByteArrayOutputStream out = new ByteArrayOutputStream(2 + r.length + s.length);
        out.write(0x30);
        out.write(r.length + s.length);
        out.write(r, 0, r.length);
        out.write(s, 0, s.length);
        return out.toByteArray();
    }

    private static byte[] encodeDerInt(byte[] src, int offset, int len) {
        int start = offset;
        int end = offset + len;
        while (start < end - 1 && src[start] == 0) {
            start++;
        }
        boolean padZero = (src[start] & 0x80) != 0;
        int valLen = (end - start) + (padZero ? 1 : 0);
        byte[] out = new byte[2 + valLen];
        out[0] = 0x02;
        out[1] = (byte) valLen;
        int dst = 2;
        if (padZero) out[dst++] = 0x00;
        System.arraycopy(src, start, out, dst, end - start);
        return out;
    }

    public class LicenseBridge {
        @JavascriptInterface
        public String getDeviceCode() {
            try {
                String aid = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
                if (aid == null || aid.isEmpty()) aid = "UNKNOWN_ANDROID";
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] hash = md.digest(("NGM-HW-V1:" + aid).getBytes(StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder("NGM-");
                for (int i = 0; i < 4; i++) {
                    if (i == 2) sb.append('-');
                    sb.append(String.format("%02X", hash[i] & 0xFF));
                }
                return sb.toString();
            } catch (Exception e) {
                Log.w(TAG, "getDeviceCode failed: " + e.getMessage());
                return "NGM-0000-0000";
            }
        }

        @JavascriptInterface
        public boolean verifySignature(final String payloadB64, final String sigB64Url) {
            try {
                if (payloadB64 == null || sigB64Url == null) return false;
                byte[] pubBytes = Base64.decode(PUBLIC_KEY_SPKI_B64, Base64.DEFAULT);
                X509EncodedKeySpec spec = new X509EncodedKeySpec(pubBytes);
                PublicKey pubKey = KeyFactory.getInstance("EC").generatePublic(spec);

                byte[] rawSig = Base64.decode(sigB64Url, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
                byte[] derSig = raw64ToDer(rawSig);
                if (derSig == null) return false;

                Signature verifier = Signature.getInstance("SHA256withECDSA");
                verifier.initVerify(pubKey);
                verifier.update(payloadB64.getBytes(StandardCharsets.UTF_8));
                return verifier.verify(derSig);
            } catch (Exception e) {
                Log.w(TAG, "License verify failed: " + e.getMessage());
                return false;
            }
        }

        @JavascriptInterface
        public void saveLicense(final String token) {
            SharedPreferences sp = getApplicationContext().getSharedPreferences(LIC_PREFS, Context.MODE_PRIVATE);
            sp.edit().putString(LIC_KEY_TOKEN, token == null ? "" : token.trim()).apply();
        }

        @JavascriptInterface
        public String loadLicense() {
            SharedPreferences sp = getApplicationContext().getSharedPreferences(LIC_PREFS, Context.MODE_PRIVATE);
            return sp.getString(LIC_KEY_TOKEN, "");
        }

        @JavascriptInterface
        public void clearLicense() {
            SharedPreferences sp = getApplicationContext().getSharedPreferences(LIC_PREFS, Context.MODE_PRIVATE);
            sp.edit().remove(LIC_KEY_TOKEN).apply();
        }

        @JavascriptInterface
        public long touchLastSeenEpoch() {
            SharedPreferences sp = getApplicationContext().getSharedPreferences(LIC_PREFS, Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            long prev = sp.getLong(LIC_KEY_LAST_SEEN, 0L);
            long maxTs = Math.max(now, prev);
            if (maxTs != prev) {
                sp.edit().putLong(LIC_KEY_LAST_SEEN, maxTs).apply();
            }
            return maxTs;
        }
    }

    public class UdpBridge {
        @JavascriptInterface
        public boolean isReady() {
            return udpSocket != null && !udpSocket.isClosed();
        }

        @JavascriptInterface
        public int getLocalPort() {
            DatagramSocket sock = ensureSocket();
            return (sock != null && !sock.isClosed()) ? sock.getLocalPort() : 0;
        }

        @JavascriptInterface
        public void rebindSocket() {
            if (sendExecutor == null || sendExecutor.isShutdown()) return;
            sendExecutor.execute(() -> {
                acquireWifiLocks();
                rebindUdpSocket();
            });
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

    private synchronized void closeTcpSocketQuietly() {
        tcpConnected = false;
        Socket s = tcpSocket;
        tcpSocket = null;
        if (s != null) {
            try { s.close(); } catch (Exception ignored) {}
        }
    }

    private void emitTcpState(final String state, final String msg) {
        final WebView wv = appWebView;
        if (wv == null) return;
        final String safeMsg = msg == null ? "" : msg.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
        final String js = "window.onNativeTcpState && window.onNativeTcpState('" + state + "','" + safeMsg + "');";
        runOnUiThread(() -> wv.evaluateJavascript(js, null));
    }

    public class TcpBridge {
        @JavascriptInterface
        public boolean isConnected() {
            return tcpConnected && tcpSocket != null && !tcpSocket.isClosed();
        }

        @JavascriptInterface
        public void connect(final String host, final int port) {
            if (tcpSendExecutor == null || tcpSendExecutor.isShutdown()) return;
            tcpSendExecutor.execute(() -> {
                closeTcpSocketQuietly();
                try {
                    Socket sock = new Socket();
                    sock.connect(new InetSocketAddress(host, port), 3500);
                    sock.setTcpNoDelay(true);
                    sock.setKeepAlive(true);
                    tcpSocket = sock;
                    tcpConnected = true;
                    emitTcpState("connected", host + ":" + port);

                    final InputStream in = sock.getInputStream();
                    tcpReaderThread = new Thread(() -> {
                        byte[] buf = new byte[4096];
                        final ByteArrayOutputStream rxBatch = new ByteArrayOutputStream(8192);
                        final Object rxLock = new Object();
                        final boolean[] flushScheduled = new boolean[] { false };
                        try {
                            while (tcpConnected && tcpSocket == sock && !sock.isClosed()) {
                                int n = in.read(buf);
                                if (n < 0) break;
                                if (n == 0) continue;
                                byte[] immediateChunk = null;
                                boolean schedule = false;
                                synchronized (rxLock) {
                                    rxBatch.write(buf, 0, n);
                                    if (rxBatch.size() >= 16384) {
                                        immediateChunk = rxBatch.toByteArray();
                                        rxBatch.reset();
                                    } else if (!flushScheduled[0]) {
                                        flushScheduled[0] = true;
                                        schedule = true;
                                    }
                                }
                                if (immediateChunk != null) {
                                    final String b64 = Base64.encodeToString(immediateChunk, Base64.NO_WRAP);
                                    final WebView wv = appWebView;
                                    if (wv != null) {
                                        final String js = "window.onNativeTcpPacket && window.onNativeTcpPacket('"
                                                + b64 + "','" + host + "'," + port + ");";
                                        runOnUiThread(() -> wv.evaluateJavascript(js, null));
                                    }
                                }
                                if (schedule) {
                                    final WebView wv = appWebView;
                                    if (wv != null) {
                                        wv.postDelayed(() -> {
                                            byte[] batch = null;
                                            synchronized (rxLock) {
                                                flushScheduled[0] = false;
                                                if (rxBatch.size() > 0) {
                                                    batch = rxBatch.toByteArray();
                                                    rxBatch.reset();
                                                }
                                            }
                                            if (batch != null && batch.length > 0) {
                                                final String b64 = Base64.encodeToString(batch, Base64.NO_WRAP);
                                                final WebView curWv = appWebView;
                                                if (curWv != null) {
                                                    final String js = "window.onNativeTcpPacket && window.onNativeTcpPacket('"
                                                            + b64 + "','" + host + "'," + port + ");";
                                                    curWv.evaluateJavascript(js, null);
                                                }
                                            }
                                        }, 25);
                                    } else {
                                        synchronized (rxLock) { flushScheduled[0] = false; }
                                    }
                                }
                            }
                        } catch (Exception e) {
                            if (tcpConnected) {
                                Log.w(TAG, "TCP read ended: " + e.getMessage());
                            }
                        } finally {
                            if (tcpSocket == sock) {
                                closeTcpSocketQuietly();
                                emitTcpState("closed", host + ":" + port);
                            }
                        }
                    }, "NextGen-TCP-RX");
                    tcpReaderThread.setDaemon(true);
                    tcpReaderThread.start();
                } catch (Exception e) {
                    closeTcpSocketQuietly();
                    Log.w(TAG, "TCP connect failed to " + host + ":" + port + " -> " + e.getMessage());
                    emitTcpState("error", e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void sendBase64(final String base64Data) {
            if (tcpSendExecutor == null || tcpSendExecutor.isShutdown()) return;
            tcpSendExecutor.execute(() -> {
                Socket sock = tcpSocket;
                if (!tcpConnected || sock == null || sock.isClosed()) return;
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    OutputStream out = sock.getOutputStream();
                    out.write(bytes);
                    out.flush();
                } catch (Exception e) {
                    Log.w(TAG, "TCP send failed: " + e.getMessage());
                    closeTcpSocketQuietly();
                    emitTcpState("error", e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void disconnect() {
            closeTcpSocketQuietly();
            emitTcpState("closed", "manual");
        }

        @JavascriptInterface
        public boolean isAuxConnected() {
            return auxTcpConnected && auxTcpSocket != null && !auxTcpSocket.isClosed();
        }

        @JavascriptInterface
        public void connectAux(final String host, final int port) {
            if (auxTcpSendExecutor == null || auxTcpSendExecutor.isShutdown()) return;
            auxTcpSendExecutor.execute(() -> {
                closeAuxTcpSocketQuietly();
                lastQu23Ms = 0L;
                lastQu24Ms = 0L;
                lastQu28Ms = 0L;
                try {
                    Socket sock = new Socket();
                    sock.connect(new InetSocketAddress(host, port), 3500);
                    sock.setTcpNoDelay(true);
                    sock.setKeepAlive(true);
                    auxTcpSocket = sock;
                    auxTcpConnected = true;
                    emitAuxTcpState("connected", host + ":" + port);

                    final InputStream in = sock.getInputStream();
                    auxTcpReaderThread = new Thread(() -> {
                        byte[] buf = new byte[16384];
                        final ByteArrayOutputStream rxBatch = new ByteArrayOutputStream(16384);
                        final Object rxLock = new Object();
                        final boolean[] flushScheduled = new boolean[] { false };
                        try {
                            while (auxTcpConnected && auxTcpSocket == sock && !sock.isClosed()) {
                                int n = in.read(buf);
                                if (n < 0) break;
                                if (n == 0) continue;
                                byte[] immediateChunk = null;
                                boolean schedule = false;
                                synchronized (rxLock) {
                                    rxBatch.write(buf, 0, n);
                                    if (rxBatch.size() >= 16384) {
                                        immediateChunk = rxBatch.toByteArray();
                                        rxBatch.reset();
                                    } else if (!flushScheduled[0]) {
                                        flushScheduled[0] = true;
                                        schedule = true;
                                    }
                                }
                                if (immediateChunk != null) {
                                    final String b64 = Base64.encodeToString(immediateChunk, Base64.NO_WRAP);
                                    final WebView wv = appWebView;
                                    if (wv != null) {
                                        final String js = "window.onNativeTcpAuxPacket && window.onNativeTcpAuxPacket('"
                                                + b64 + "','" + host + "'," + port + ");";
                                        runOnUiThread(() -> wv.evaluateJavascript(js, null));
                                    }
                                }
                                if (schedule) {
                                    final WebView wv = appWebView;
                                    if (wv != null) {
                                        wv.postDelayed(() -> {
                                            byte[] batch = null;
                                            synchronized (rxLock) {
                                                flushScheduled[0] = false;
                                                if (rxBatch.size() > 0) {
                                                    batch = rxBatch.toByteArray();
                                                    rxBatch.reset();
                                                }
                                            }
                                            if (batch != null && batch.length > 0) {
                                                final String b64 = Base64.encodeToString(batch, Base64.NO_WRAP);
                                                final WebView curWv = appWebView;
                                                if (curWv != null) {
                                                    final String js = "window.onNativeTcpAuxPacket && window.onNativeTcpAuxPacket('"
                                                            + b64 + "','" + host + "'," + port + ");";
                                                    curWv.evaluateJavascript(js, null);
                                                }
                                            }
                                        }, 25);
                                    } else {
                                        synchronized (rxLock) { flushScheduled[0] = false; }
                                    }
                                }
                            }
                        } catch (Exception e) {
                            if (auxTcpConnected) {
                                Log.w(TAG, "Aux TCP read ended: " + e.getMessage());
                            }
                        } finally {
                            if (auxTcpSocket == sock) {
                                closeAuxTcpSocketQuietly();
                                emitAuxTcpState("closed", host + ":" + port);
                            }
                        }
                    }, "NextGen-TCP-AUX-RX");
                    auxTcpReaderThread.setDaemon(true);
                    auxTcpReaderThread.start();
                } catch (Exception e) {
                    closeAuxTcpSocketQuietly();
                    Log.w(TAG, "Aux TCP connect failed to " + host + ":" + port + " -> " + e.getMessage());
                    emitAuxTcpState("error", e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void sendAuxBase64(final String base64Data) {
            if (auxTcpSendExecutor == null || auxTcpSendExecutor.isShutdown()) return;
            auxTcpSendExecutor.execute(() -> {
                Socket sock = auxTcpSocket;
                if (!auxTcpConnected || sock == null || sock.isClosed()) return;
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    OutputStream out = sock.getOutputStream();
                    out.write(bytes);
                    out.flush();
                } catch (Exception e) {
                    Log.w(TAG, "Aux TCP send failed: " + e.getMessage());
                    closeAuxTcpSocketQuietly();
                    emitAuxTcpState("error", e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void disconnectAux() {
            closeAuxTcpSocketQuietly();
        }
    }

    private synchronized void closeAuxTcpSocketQuietly() {
        auxTcpConnected = false;
        Socket s = auxTcpSocket;
        auxTcpSocket = null;
        if (s != null) {
            try { s.close(); } catch (Exception ignored) {}
        }
    }

    private void emitAuxTcpState(final String state, final String msg) {
        final WebView wv = appWebView;
        if (wv == null) return;
        final String safeMsg = msg == null ? "" : msg.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
        final String js = "window.onNativeTcpAuxState && window.onNativeTcpAuxState('" + state + "','" + safeMsg + "');";
        runOnUiThread(() -> wv.evaluateJavascript(js, null));
    }

    /**
     * NativeFileBridge — JavaScript'ten gelen .txt ve .json dosyalarını
     * Android Downloads/NextGenMix klasörüne kaydeder (API 29+ MediaStore, izin gerektirmez).
     * Geri dönüş: kaydedilen dosyanın tam yolu veya hata mesajı.
     */
    public class FileBridge {
        private static final String SUBDIR = "NextGenMix";

        private String saveToDownloads(String filename, String mimeType, String content) {
            try {
                android.content.ContentValues values = new android.content.ContentValues();
                values.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(android.provider.MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + SUBDIR);

                android.content.ContentResolver resolver = getApplicationContext().getContentResolver();
                android.net.Uri uri = resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return "MediaStore insert failed";

                try (java.io.OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) return "openOutputStream failed";
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }

                // Dosya yolunu bul (Android 10+ MediaStore.Downloads.DATA null dönebilir -> uri/relative path dön)
                String[] projection = { android.provider.MediaStore.Downloads.DATA };
                try (android.database.Cursor cursor = resolver.query(uri, projection, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int idx = cursor.getColumnIndex(android.provider.MediaStore.Downloads.DATA);
                        if (idx >= 0) {
                            String p = cursor.getString(idx);
                            if (p != null && !p.trim().isEmpty()) return p;
                        }
                    }
                }
                return "SAVED:Downloads/" + SUBDIR + "/" + filename + " (" + uri.toString() + ")";
            } catch (Exception e) {
                Log.e(TAG, "FileBridge save failed: " + e.getMessage());
                return "ERROR: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String saveText(String filename, String content) {
            return saveToDownloads(filename, "text/plain", content);
        }

        @JavascriptInterface
        public String saveJson(String filename, String content) {
            return saveToDownloads(filename, "application/json", content);
        }

        /**
         * Tek çağrıda hem .txt hem .json kaydet.
         * JSON array [txtResult, jsonResult] olarak döner.
         */
        @JavascriptInterface
        public String saveBoth(
            String txtFilename, String txtContent,
            String jsonFilename, String jsonContent) {
            String txtResult = saveToDownloads(txtFilename, "text/plain", txtContent);
            String jsonResult = saveToDownloads(jsonFilename, "application/json", jsonContent);
            return "[" + escapeJson(txtResult) + "," + escapeJson(jsonResult) + "]";
        }

        private String escapeJson(String s) {
            if (s == null) return "null";
            StringBuilder sb = new StringBuilder("\"");
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                switch (c) {
                    case '\\': sb.append("\\\\"); break;
                    case '"': sb.append("\\\""); break;
                    case '\n': sb.append("\\n"); break;
                    case '\r': sb.append("\\r"); break;
                    case '\t': sb.append("\\t"); break;
                    default:
                        if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                        else sb.append(c);
                }
            }
            return sb.append("\"").toString();
        }

        @JavascriptInterface
        public String shareFile(String filename, String mimeType, String content) {
            try {
                String safeName = (filename == null || filename.trim().isEmpty())
                        ? "nextgen_show.json"
                        : filename.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
                if (safeName.isEmpty() || safeName.equals(".") || safeName.equals("..")) {
                    safeName = "nextgen_show.json";
                }
                File shareDir = new File(getCacheDir(), "share");
                if (!shareDir.exists() && !shareDir.mkdirs()) {
                    return "ERROR: share dir create failed";
                }
                File outFile = new File(shareDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write((content == null ? "" : content).getBytes(StandardCharsets.UTF_8));
                    fos.flush();
                }
                Uri uri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );
                String mime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/json" : mimeType.trim();
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType(mime);
                sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
                sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                final Intent chooser = Intent.createChooser(sendIntent, safeName);
                runOnUiThread(() -> {
                    try {
                        startActivity(chooser);
                    } catch (Exception ex) {
                        Log.w(TAG, "Share chooser failed: " + ex.getMessage());
                    }
                });
                return "OK:" + safeName;
            } catch (Exception e) {
                Log.e(TAG, "FileBridge shareFile failed: " + e.getMessage());
                return "ERROR: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public boolean isAvailable() {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
        }

        @JavascriptInterface
        public String saveTextFile(String filename, String content, String mimeType) {
            try {
                String safeName = (filename == null || filename.trim().isEmpty())
                        ? "nextgen_export.txt"
                        : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
                String mime = (mimeType == null || mimeType.trim().isEmpty())
                        ? (safeName.endsWith(".json") ? "application/json" : "text/plain")
                        : mimeType;
                byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NextGenMix");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "ERR:MediaStore insert null";
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return "ERR:OutputStream null";
                        os.write(bytes);
                        os.flush();
                    }
                    return "OK:Downloads/NextGenMix/" + safeName;
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = getFilesDir();
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return "OK:" + out.getAbsolutePath();
                }
            } catch (Exception e) {
                Log.e(TAG, "saveTextFile error: " + e.getMessage());
                return "ERR:" + e.getMessage();
            }
        }
    }

    /** Android arka plan / güvenli çıkış / fiziksel tuş & parlaklık köprüsü (NativeApp) */
    public class AppBridge {
        @JavascriptInterface
        public void moveToBackground() {
            runOnUiThread(() -> moveTaskToBack(true));
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finishAffinity);
        }

        @JavascriptInterface
        public void setVolumeKeyMode(final String mode) {
            if ("fader".equals(mode) || "system".equals(mode) || "block".equals(mode)) {
                volumeKeyMode = mode;
            } else {
                volumeKeyMode = "block";
            }
        }

        @JavascriptInterface
        public void setScreenBrightness(final float level) {
            runOnUiThread(() -> {
                try {
                    Window w = getWindow();
                    if (w == null) return;
                    WindowManager.LayoutParams lp = w.getAttributes();
                    if (level < 0f) {
                        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                    } else {
                        lp.screenBrightness = Math.max(0.05f, Math.min(1.0f, level));
                    }
                    w.setAttributes(lp);
                } catch (Exception e) {
                    Log.w(TAG, "setScreenBrightness failed: " + e.getMessage());
                }
            });
        }
    }

    /* =====================================================================
       [GEÇİCİ GELİŞTİRİCİ] Qu-24 Protokol Kazıma Sihirbazı Çift Yönlü TCP Proxy
       - iPad (Qu-Pad) <-> Android (port 51325) <-> Qu-24 (port 51325)
       - Sıfır gecikmeli doğrudan TCP iletimi + WebView'a eşzamansız Base64 kopyası
       ===================================================================== */
    private String findLocalIpv4() {
        String fallback = "";
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                String nName = nif.getName() == null ? "" : nif.getName().toLowerCase();
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs != null && addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (!(addr instanceof Inet4Address) || addr.isLoopbackAddress()) continue;
                    String ip = addr.getHostAddress();
                    if (ip == null || ip.isEmpty()) continue;
                    if (nName.startsWith("wlan") || nName.startsWith("eth") || nName.startsWith("en")) {
                        return ip;
                    }
                    if (fallback.isEmpty()) fallback = ip;
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "findLocalIpv4 failed: " + e.getMessage());
        }
        return fallback.isEmpty() ? "0.0.0.0" : fallback;
    }

    private void emitProxyState(final String st, final String info) {
        final WebView wv = appWebView;
        if (wv == null) return;
        final String safeInfo = info == null ? "" : info.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
        final String js = "window.onNativeTcpProxyState && window.onNativeTcpProxyState('" + st + "','" + safeInfo + "');";
        runOnUiThread(() -> wv.evaluateJavascript(js, null));
    }

    private void emitProxyData(final String dir, final byte[] data, final int len) {
        if (len <= 0) return;
        final WebView wv = appWebView;
        if (wv == null) return;
        final String b64 = Base64.encodeToString(data, 0, len, Base64.NO_WRAP);
        final String js = "window.onNativeTcpProxyData && window.onNativeTcpProxyData('" + dir + "','" + b64 + "');";
        runOnUiThread(() -> wv.evaluateJavascript(js, null));
    }

    private synchronized void closeProxyPairQuietly() {
        Socket c = proxyClientSocket;
        Socket u = proxyUpstreamSocket;
        proxyClientSocket = null;
        proxyUpstreamSocket = null;
        proxyClientAddr = "";
        if (c != null) {
            try { c.close(); } catch (Exception ignored) {}
        }
        if (u != null) {
            try { u.close(); } catch (Exception ignored) {}
        }
    }

    private synchronized void stopTcpProxyQuietly() {
        proxyRunning = false;
        ServerSocket ss = proxyServerSocket;
        proxyServerSocket = null;
        if (ss != null) {
            try { ss.close(); } catch (Exception ignored) {}
        }
        closeProxyPairQuietly();
    }

    private void startRelayThread(final String name, final String dir, final Socket src, final Socket dst) {
        Thread t = new Thread(() -> {
            byte[] buf = new byte[4096];
            try {
                InputStream in = src.getInputStream();
                OutputStream out = dst.getOutputStream();
                while (proxyRunning && !src.isClosed() && !dst.isClosed()) {
                    int n = in.read(buf);
                    if (n < 0) break;
                    if (n == 0) continue;
                    // 1. Önce sıfır gecikme ile karşı tarafa ilet
                    out.write(buf, 0, n);
                    out.flush();
                    // 2. Eşzamansız olarak WebView'a kopyasını gönder
                    byte[] copy = new byte[n];
                    System.arraycopy(buf, 0, copy, 0, n);
                    emitProxyData(dir, copy, n);
                }
            } catch (Exception e) {
                if (proxyRunning) {
                    Log.w(TAG, "Proxy relay (" + dir + ") ended: " + e.getMessage());
                }
            } finally {
                if (proxyClientSocket == src || proxyClientSocket == dst) {
                    closeProxyPairQuietly();
                    if (proxyRunning) {
                        emitProxyState("client_disconnected", dir);
                    }
                }
            }
        }, name);
        t.setDaemon(true);
        t.start();
    }

    public class TcpProxyBridge {
        @JavascriptInterface
        public String getLocalIp() {
            return findLocalIpv4();
        }

        @JavascriptInterface
        public boolean isRunning() {
            return proxyRunning && proxyServerSocket != null && !proxyServerSocket.isClosed();
        }

        @JavascriptInterface
        public boolean isClientConnected() {
            return proxyRunning && proxyClientSocket != null && !proxyClientSocket.isClosed()
                    && proxyUpstreamSocket != null && !proxyUpstreamSocket.isClosed();
        }

        @JavascriptInterface
        public String startProxy(final String targetHost, final int listenPort, final int targetPort) {
            final String host = targetHost == null ? "" : targetHost.trim();
            if (host.isEmpty()) {
                emitProxyState("error", "Qu-24 IP adresi boş olamaz");
                return "ERR:empty_host";
            }
            stopTcpProxyQuietly();
            proxyTargetHost = host;
            proxyListenPort = listenPort > 0 ? listenPort : 51325;
            proxyTargetPort = targetPort > 0 ? targetPort : 51325;
            proxyRunning = true;

            proxyAcceptThread = new Thread(() -> {
                try {
                    ServerSocket ss = new ServerSocket();
                    ss.setReuseAddress(true);
                    ss.bind(new InetSocketAddress(proxyListenPort));
                    proxyServerSocket = ss;
                    emitProxyState("listening", findLocalIpv4() + ":" + proxyListenPort + " -> " + proxyTargetHost + ":" + proxyTargetPort);

                    while (proxyRunning && !ss.isClosed()) {
                        Socket client = ss.accept();
                        if (!proxyRunning) {
                            try { client.close(); } catch (Exception ignored) {}
                            break;
                        }
                        closeProxyPairQuietly();
                        try {
                            client.setTcpNoDelay(true);
                            client.setKeepAlive(true);
                            String cIp = client.getInetAddress() != null ? client.getInetAddress().getHostAddress() : "iPad";
                            proxyClientAddr = cIp;
                            emitProxyState("client_connected", cIp);

                            Socket upstream = new Socket();
                            upstream.connect(new InetSocketAddress(proxyTargetHost, proxyTargetPort), 4000);
                            upstream.setTcpNoDelay(true);
                            upstream.setKeepAlive(true);

                            proxyClientSocket = client;
                            proxyUpstreamSocket = upstream;
                            emitProxyState("upstream_connected", cIp + " <-> " + proxyTargetHost + ":" + proxyTargetPort);

                            startRelayThread("NG-Proxy-C2S", "c2s", client, upstream);
                            startRelayThread("NG-Proxy-S2C", "s2c", upstream, client);
                        } catch (Exception ex) {
                            Log.w(TAG, "Proxy upstream connect failed: " + ex.getMessage());
                            try { client.close(); } catch (Exception ignored) {}
                            closeProxyPairQuietly();
                            emitProxyState("error", "Qu-24 bağlantısı kurulamadı (" + proxyTargetHost + ":" + proxyTargetPort + "): " + ex.getMessage());
                        }
                    }
                } catch (Exception e) {
                    if (proxyRunning) {
                        Log.e(TAG, "Proxy server error: " + e.getMessage());
                        emitProxyState("error", "Port " + proxyListenPort + " dinlenemedi: " + e.getMessage());
                    }
                } finally {
                    stopTcpProxyQuietly();
                    emitProxyState("stopped", "closed");
                }
            }, "NG-Proxy-Accept");
            proxyAcceptThread.setDaemon(true);
            proxyAcceptThread.start();
            return "OK";
        }

        @JavascriptInterface
        public void stopProxy() {
            stopTcpProxyQuietly();
            emitProxyState("stopped", "manual");
        }
    }

    @Override
    public void onDestroy() {
        listening = false;
        stopTcpProxyQuietly();
        unregisterStageWifiBinding();
        closeTcpSocketQuietly();
        closeAuxTcpSocketQuietly();
        if (sendExecutor != null) {
            sendExecutor.shutdownNow();
        }
        if (tcpSendExecutor != null) {
            tcpSendExecutor.shutdownNow();
        }
        if (auxTcpSendExecutor != null) {
            auxTcpSendExecutor.shutdownNow();
        }
        if (udpSocket != null && !udpSocket.isClosed()) {
            udpSocket.close();
        }
        if (multicastLock != null && multicastLock.isHeld()) {
            try { multicastLock.release(); } catch (Exception ignored) {}
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try { wifiLock.release(); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}
