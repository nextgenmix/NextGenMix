package com.nextgenmix.controller;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * [GEÇİCİ GELİŞTİRİCİ] Allen & Heath Qu-24 Çift Yönlü Native TCP Proxy Foreground Servisi.
 * - 0.0.0.0:51325 (SO_REUSEADDR) üzerinde gerçek OS ServerSocket açar.
 * - iPad (Qu-Pad) <-> Android Proxy <-> Qu-24 (51325) arasında sıfır gecikmeli çift yönlü byte-stream iletir.
 * - Ekran kapandığında / arka planda soketin kesilmemesi için Foreground Service + PARTIAL_WAKE_LOCK + WifiLock tutar.
 * - POST_NOTIFICATIONS reddedilse bile startForeground() kesintisiz devam eder.
 * - Çift yönlü soket temizliği (zombi oturum koruması) ve 50ms batch'li native VU/Ping filtresi içerir.
 */
public class QuProxyService extends Service {
    private static final String TAG = "QuProxyService";
    private static final String CHANNEL_ID = "ngmix_qu_proxy_channel";
    private static final int NOTIF_ID = 51325;

    public static final String ACTION_START = "com.nextgenmix.controller.QU_PROXY_START";
    public static final String ACTION_STOP = "com.nextgenmix.controller.QU_PROXY_STOP";
    public static final String EXTRA_TARGET_HOST = "targetHost";
    public static final String EXTRA_LISTEN_PORT = "listenPort";
    public static final String EXTRA_TARGET_PORT = "targetPort";
    public static final String EXTRA_FILTER_METERS = "filterMeters";

    public interface ProxyEventListener {
        void onState(String state, String info, String clientIp, int activeClients);
        void onData(String dir, String base64, String hexPreview, int len, String clientIp, int filteredPings, int filteredMeters);
    }

    public static final class StartResult {
        public final boolean ok;
        public final String error;
        public final String localIp;
        public final int listenPort;
        public final String targetHost;
        public final int targetPort;

        StartResult(boolean ok, String error, String localIp, int listenPort, String targetHost, int targetPort) {
            this.ok = ok;
            this.error = error;
            this.localIp = localIp;
            this.listenPort = listenPort;
            this.targetHost = targetHost;
            this.targetPort = targetPort;
        }
    }

    private static final Set<ProxyEventListener> LISTENERS =
            Collections.newSetFromMap(new ConcurrentHashMap<>());

    private static volatile QuProxyService instance;
    private static final Object ENGINE_LOCK = new Object();
    private static final AtomicLong SESSION_SEQ = new AtomicLong(0L);

    private static volatile boolean running = false;
    private static volatile ServerSocket serverSocket = null;
    private static volatile String targetHost = "";
    private static volatile int listenPort = 51325;
    private static volatile int targetPort = 51325;
    private static volatile boolean filterMeters = true;
    private static volatile String lastClientIp = "";

    private static final Set<ProxyPair> ACTIVE_PAIRS =
            Collections.newSetFromMap(new ConcurrentHashMap<>());

    private static volatile ScheduledExecutorService batchScheduler;
    private static volatile UiTapBatcher c2sBatcher;
    private static volatile UiTapBatcher s2cBatcher;

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    public static void addListener(ProxyEventListener l) {
        if (l != null) LISTENERS.add(l);
    }

    public static void removeListener(ProxyEventListener l) {
        if (l != null) LISTENERS.remove(l);
    }

    public static boolean isRunning() {
        ServerSocket ss = serverSocket;
        return running && ss != null && !ss.isClosed() && ss.isBound();
    }

    public static int getActiveClientCount() {
        return ACTIVE_PAIRS.size();
    }

    public static String getLastClientIp() {
        return lastClientIp;
    }

    public static String getTargetHost() {
        return targetHost;
    }

    public static int getListenPort() {
        return listenPort;
    }

    public static int getTargetPort() {
        return targetPort;
    }

    public static boolean isFilterMeters() {
        return filterMeters;
    }

    public static void setFilterMeters(boolean enabled) {
        filterMeters = enabled;
        UiTapBatcher b1 = c2sBatcher;
        UiTapBatcher b2 = s2cBatcher;
        if (b1 != null) b1.setFilterEnabled(enabled);
        if (b2 != null) b2.setFilterEnabled(enabled);
    }

    public static String findLocalIpv4() {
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

    private static void emitState(String state, String info, String clientIp) {
        int cnt = ACTIVE_PAIRS.size();
        for (ProxyEventListener l : LISTENERS) {
            try {
                l.onState(state, info == null ? "" : info, clientIp == null ? "" : clientIp, cnt);
            } catch (Exception e) {
                Log.w(TAG, "Listener onState error: " + e.getMessage());
            }
        }
    }

    private static void emitData(String dir, byte[] payload, int filteredPings, int filteredMeters, String clientIp) {
        if ((payload == null || payload.length == 0) && filteredPings == 0 && filteredMeters == 0) return;
        String b64 = (payload != null && payload.length > 0)
                ? Base64.encodeToString(payload, Base64.NO_WRAP)
                : "";
        String hex = (payload != null && payload.length > 0)
                ? bytesToHexPreview(payload, 32)
                : "";
        int len = payload != null ? payload.length : 0;
        for (ProxyEventListener l : LISTENERS) {
            try {
                l.onData(dir, b64, hex, len, clientIp == null ? "" : clientIp, filteredPings, filteredMeters);
            } catch (Exception e) {
                Log.w(TAG, "Listener onData error: " + e.getMessage());
            }
        }
    }

    private static String bytesToHexPreview(byte[] data, int maxBytes) {
        int n = Math.min(data.length, maxBytes);
        StringBuilder sb = new StringBuilder(n * 3);
        for (int i = 0; i < n; i++) {
            if (i > 0) sb.append(' ');
            int v = data[i] & 0xFF;
            if (v < 16) sb.append('0');
            sb.append(Integer.toHexString(v).toUpperCase());
        }
        if (data.length > maxBytes) {
            sb.append(" ... (+").append(data.length - maxBytes).append("B)");
        }
        return sb.toString();
    }

    /**
     * Foreground servisi başlatır ve 0.0.0.0:listenPort bind sonucunu bekleyip döner.
     */
    public static StartResult startEngine(Context ctx, String host, int lPort, int tPort, boolean filterVu) {
        final String cleanHost = host == null ? "" : host.trim();
        final int lp = lPort > 0 ? lPort : 51325;
        final int tp = tPort > 0 ? tPort : 51325;
        if (cleanHost.isEmpty()) {
            emitState("error", "Qu-24 IP adresi boş olamaz", "");
            return new StartResult(false, "Qu-24 IP adresi boş olamaz", findLocalIpv4(), lp, "", tp);
        }

        // Foreground servisi başlat (POST_NOTIFICATIONS reddedilse bile güvenli)
        try {
            Intent svcIntent = new Intent(ctx.getApplicationContext(), QuProxyService.class);
            svcIntent.setAction(ACTION_START);
            svcIntent.putExtra(EXTRA_TARGET_HOST, cleanHost);
            svcIntent.putExtra(EXTRA_LISTEN_PORT, lp);
            svcIntent.putExtra(EXTRA_TARGET_PORT, tp);
            svcIntent.putExtra(EXTRA_FILTER_METERS, filterVu);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.getApplicationContext().startForegroundService(svcIntent);
            } else {
                ctx.getApplicationContext().startService(svcIntent);
            }
        } catch (Throwable t) {
            Log.w(TAG, "startForegroundService fallback (proxy socket yine de açılacak): " + t.getMessage());
        }

        // Eski oturumu temizle ve yeni ServerSocket'i 0.0.0.0:lp üzerine kesin bağla
        stopEngineInternal(false);

        final long mySession = SESSION_SEQ.incrementAndGet();
        final CountDownLatch bindLatch = new CountDownLatch(1);
        final String[] bindErr = new String[] { null };

        synchronized (ENGINE_LOCK) {
            targetHost = cleanHost;
            listenPort = lp;
            targetPort = tp;
            filterMeters = filterVu;
            lastClientIp = "";
            running = true;
            startBatchersLocked();
        }

        Thread acceptThread = new Thread(() -> {
            ServerSocket ss = null;
            try {
                ss = new ServerSocket();
                ss.setReuseAddress(true);
                ss.bind(new InetSocketAddress("0.0.0.0", lp), 50);
                synchronized (ENGINE_LOCK) {
                    if (SESSION_SEQ.get() != mySession || !running) {
                        closeQuietly(ss);
                        bindErr[0] = "Oturum iptal edildi";
                        bindLatch.countDown();
                        return;
                    }
                    serverSocket = ss;
                }
                String localIp = findLocalIpv4();
                Log.i(TAG, "QuProxy listening on 0.0.0.0:" + lp + " (local " + localIp + ") -> " + cleanHost + ":" + tp);
                bindLatch.countDown();
                emitState("listening", localIp + ":" + lp + " (0.0.0.0:" + lp + ") -> " + cleanHost + ":" + tp, "");

                while (running && SESSION_SEQ.get() == mySession && !ss.isClosed()) {
                    Socket client = ss.accept();
                    if (!running || SESSION_SEQ.get() != mySession) {
                        closeQuietly(client);
                        break;
                    }
                    handleIncomingClient(mySession, client, cleanHost, tp);
                }
            } catch (Exception e) {
                if (bindLatch.getCount() > 0) {
                    bindErr[0] = "Port " + lp + " dinlenemedi: " + e.getMessage();
                    bindLatch.countDown();
                }
                if (running && SESSION_SEQ.get() == mySession) {
                    Log.e(TAG, "QuProxy ServerSocket error: " + e.getMessage());
                    emitState("error", "Port " + lp + " dinlenemedi: " + e.getMessage(), "");
                }
            } finally {
                closeQuietly(ss);
                // SADECE kendi oturumumuz hala aktifse temizlik yap (race-condition kesin koruması)
                if (SESSION_SEQ.get() == mySession) {
                    stopEngineInternal(true);
                }
            }
        }, "NG-QuProxy-Accept-" + mySession);
        acceptThread.setDaemon(true);
        acceptThread.start();

        try {
            if (!bindLatch.await(3000, TimeUnit.MILLISECONDS)) {
                return new StartResult(false, "Port " + lp + " bağlanma zaman aşımı", findLocalIpv4(), lp, cleanHost, tp);
            }
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            return new StartResult(false, "Bağlanma kesintiye uğradı", findLocalIpv4(), lp, cleanHost, tp);
        }

        if (bindErr[0] != null) {
            return new StartResult(false, bindErr[0], findLocalIpv4(), lp, cleanHost, tp);
        }
        return new StartResult(true, "", findLocalIpv4(), lp, cleanHost, tp);
    }

    private static void handleIncomingClient(long mySession, Socket client, String host, int port) {
        Thread connectThread = new Thread(() -> {
            String cIp = client.getInetAddress() != null ? client.getInetAddress().getHostAddress() : "iPad";
            Socket upstream = null;
            try {
                client.setTcpNoDelay(true);
                client.setKeepAlive(true);
                client.setReceiveBufferSize(16384);
                client.setSendBufferSize(16384);
                lastClientIp = cIp;
                emitState("client_connected", cIp, cIp);

                upstream = new Socket();
                upstream.connect(new InetSocketAddress(host, port), 4000);
                upstream.setTcpNoDelay(true);
                upstream.setKeepAlive(true);
                upstream.setReceiveBufferSize(16384);
                upstream.setSendBufferSize(16384);

                if (!running || SESSION_SEQ.get() != mySession) {
                    closeQuietly(client);
                    closeQuietly(upstream);
                    return;
                }

                ProxyPair pair = new ProxyPair(client, upstream, cIp);
                ACTIVE_PAIRS.add(pair);
                emitState("upstream_connected", cIp + " <-> " + host + ":" + port, cIp);

                startRelayThread("NG-QuProxy-C2S-" + cIp, mySession, pair, "c2s", client, upstream);
                startRelayThread("NG-QuProxy-S2C-" + cIp, mySession, pair, "s2c", upstream, client);
            } catch (Exception ex) {
                Log.w(TAG, "QuProxy upstream connect failed (" + host + ":" + port + "): " + ex.getMessage());
                closeQuietly(client);
                closeQuietly(upstream);
                if (running && SESSION_SEQ.get() == mySession) {
                    emitState("error", "Qu-24 bağlantısı kurulamadı (" + host + ":" + port + "): " + ex.getMessage(), cIp);
                }
            }
        }, "NG-QuProxy-Dial");
        connectThread.setDaemon(true);
        connectThread.start();
    }

    private static void startRelayThread(String threadName, long mySession, ProxyPair pair, String dir, Socket src, Socket dst) {
        Thread t = new Thread(() -> {
            byte[] buf = new byte[8192];
            try {
                InputStream in = src.getInputStream();
                OutputStream out = dst.getOutputStream();
                while (running && SESSION_SEQ.get() == mySession && !pair.isClosed() && !src.isClosed() && !dst.isClosed()) {
                    int n = in.read(buf);
                    if (n < 0) break; // EOF -> çift yönlü temizlik tetiklenir
                    if (n == 0) continue;

                    // 1. ÖNCE sıfır gecikme ile ham byte'ları karşı tarafa kayıpsız ilet
                    out.write(buf, 0, n);
                    out.flush();

                    // 2. UI tap batcher'a kopyasını besle (50ms gruplama + opsiyonel VU/Ping filtresi)
                    UiTapBatcher batcher = "c2s".equals(dir) ? c2sBatcher : s2cBatcher;
                    if (batcher != null) {
                        batcher.feed(buf, 0, n, pair.clientIp);
                    }
                }
            } catch (Exception e) {
                if (running && !pair.isClosed()) {
                    Log.w(TAG, "QuProxy relay (" + dir + ") ended: " + e.getMessage());
                }
            } finally {
                // ÇİFT YÖNLÜ SOKET TEMİZLİĞİ: Bir taraf kapandığında/hata verdiğinde diğer taraf da ANINDA kapanır (zombi oturum sıfır)
                boolean firstClose = pair.closeBoth(dir);
                ACTIVE_PAIRS.remove(pair);
                if (firstClose && running && SESSION_SEQ.get() == mySession) {
                    emitState("client_disconnected", dir + " (" + pair.clientIp + ")", pair.clientIp);
                }
            }
        }, threadName);
        t.setDaemon(true);
        t.start();
    }

    public static void stopEngine(Context ctx) {
        stopEngineInternal(true);
        if (ctx != null) {
            try {
                Intent stopIntent = new Intent(ctx.getApplicationContext(), QuProxyService.class);
                stopIntent.setAction(ACTION_STOP);
                ctx.getApplicationContext().stopService(stopIntent);
            } catch (Exception ignored) {}
        }
    }

    private static void stopEngineInternal(boolean emitStopped) {
        List<ProxyPair> toClose;
        ServerSocket ss;
        synchronized (ENGINE_LOCK) {
            running = false;
            SESSION_SEQ.incrementAndGet();
            ss = serverSocket;
            serverSocket = null;
            toClose = new ArrayList<>(ACTIVE_PAIRS);
            ACTIVE_PAIRS.clear();
            stopBatchersLocked();
        }
        closeQuietly(ss);
        for (ProxyPair p : toClose) {
            p.closeBoth("stop");
        }
        QuProxyService svc = instance;
        if (svc != null) {
            svc.releaseLocksAndStopForeground();
        }
        if (emitStopped) {
            emitState("stopped", "closed", "");
        }
    }

    private static void startBatchersLocked() {
        stopBatchersLocked();
        c2sBatcher = new UiTapBatcher("c2s", filterMeters);
        s2cBatcher = new UiTapBatcher("s2c", filterMeters);
        batchScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "NG-QuProxy-Batch50ms");
            t.setDaemon(true);
            return t;
        });
        batchScheduler.scheduleAtFixedRate(() -> {
            try {
                UiTapBatcher b1 = c2sBatcher;
                UiTapBatcher b2 = s2cBatcher;
                if (b1 != null) b1.flush(false);
                if (b2 != null) b2.flush(false);
            } catch (Exception e) {
                Log.w(TAG, "Batch flush error: " + e.getMessage());
            }
        }, 50, 50, TimeUnit.MILLISECONDS);
    }

    private static void stopBatchersLocked() {
        ScheduledExecutorService sch = batchScheduler;
        batchScheduler = null;
        if (sch != null) {
            try { sch.shutdownNow(); } catch (Exception ignored) {}
        }
        UiTapBatcher b1 = c2sBatcher;
        UiTapBatcher b2 = s2cBatcher;
        c2sBatcher = null;
        s2cBatcher = null;
        if (b1 != null) b1.flush(true);
        if (b2 != null) b2.flush(true);
    }

    private static void closeQuietly(Socket s) {
        if (s == null) return;
        try { s.shutdownInput(); } catch (Exception ignored) {}
        try { s.shutdownOutput(); } catch (Exception ignored) {}
        try { s.close(); } catch (Exception ignored) {}
    }

    private static void closeQuietly(ServerSocket ss) {
        if (ss == null) return;
        try { ss.close(); } catch (Exception ignored) {}
    }

    private static final class ProxyPair {
        final Socket client;
        final Socket upstream;
        final String clientIp;
        final AtomicBoolean closed = new AtomicBoolean(false);

        ProxyPair(Socket client, Socket upstream, String clientIp) {
            this.client = client;
            this.upstream = upstream;
            this.clientIp = clientIp;
        }

        boolean isClosed() {
            return closed.get();
        }

        boolean closeBoth(String reason) {
            if (!closed.compareAndSet(false, true)) return false;
            Log.i(TAG, "Closing proxy pair (" + clientIp + ") reason=" + reason);
            closeQuietly(client);
            closeQuietly(upstream);
            return true;
        }
    }

    /**
     * 50ms UI batcher + opsiyonel native VU Meter / Ping (0xFE, 0xF8, Qu SysEx 0x04/0x12) filtresi.
     * NOT: Sadece WebView'a giden log/event kopyasını filtreler; gerçek iPad <-> Qu-24 akışına DOKUNMAZ.
     */
    private static final class UiTapBatcher {
        private static final int MAX_BATCH_BYTES = 16384;
        private final String dir;
        private volatile boolean filterEnabled;
        private final Object lock = new Object();
        private final ByteArrayOutputStream outBuf = new ByteArrayOutputStream(4096);
        private final ByteArrayOutputStream sysExBuf = new ByteArrayOutputStream(256);
        private boolean inSysEx = false;
        private final AtomicInteger pendingPings = new AtomicInteger(0);
        private final AtomicInteger pendingMeters = new AtomicInteger(0);
        private volatile String lastIp = "";
        private long lastFilterOnlyEmitMs = 0L;

        UiTapBatcher(String dir, boolean filterEnabled) {
            this.dir = dir;
            this.filterEnabled = filterEnabled;
        }

        void setFilterEnabled(boolean enabled) {
            this.filterEnabled = enabled;
        }

        void feed(byte[] src, int off, int len, String clientIp) {
            if (len <= 0) return;
            lastIp = clientIp == null ? "" : clientIp;
            boolean needImmediateFlush = false;
            synchronized (lock) {
                if (!filterEnabled) {
                    outBuf.write(src, off, len);
                } else {
                    for (int i = off; i < off + len; i++) {
                        int b = src[i] & 0xFF;
                        // Active Sensing (0xFE) & MIDI Clock (0xF8) anında filtrele
                        if (b == 0xFE || b == 0xF8) {
                            pendingPings.incrementAndGet();
                            continue;
                        }
                        if (b == 0xF0) {
                            if (inSysEx && sysExBuf.size() > 0) {
                                byte[] prev = sysExBuf.toByteArray();
                                outBuf.write(prev, 0, prev.length);
                                sysExBuf.reset();
                            }
                            inSysEx = true;
                            sysExBuf.reset();
                            sysExBuf.write(0xF0);
                            continue;
                        }
                        if (inSysEx) {
                            sysExBuf.write(b);
                            if (b == 0xF7) {
                                byte[] msg = sysExBuf.toByteArray();
                                sysExBuf.reset();
                                inSysEx = false;
                                int kind = classifyQuNoiseSysEx(msg);
                                if (kind == 1) {
                                    pendingMeters.incrementAndGet();
                                } else if (kind == 2) {
                                    pendingPings.incrementAndGet();
                                } else {
                                    outBuf.write(msg, 0, msg.length);
                                }
                            } else if (sysExBuf.size() > 65536) {
                                byte[] overflow = sysExBuf.toByteArray();
                                outBuf.write(overflow, 0, overflow.length);
                                sysExBuf.reset();
                                inSysEx = false;
                            }
                            continue;
                        }
                        outBuf.write(b);
                    }
                }
                if (outBuf.size() >= MAX_BATCH_BYTES) {
                    needImmediateFlush = true;
                }
            }
            if (needImmediateFlush) {
                flush(false);
            }
        }

        /** 0 = gerçek komut, 1 = VU meter/LED akışı, 2 = boş keep-alive ping */
        private static int classifyQuNoiseSysEx(byte[] buf) {
            if (buf.length < 10) return 0;
            if ((buf[1] & 0xFF) == 0x00 && (buf[2] & 0xFF) == 0x00
                    && (buf[3] & 0xFF) == 0x1A && (buf[4] & 0xFF) == 0x50
                    && (buf[5] & 0xFF) == 0x11) {
                int cmd = buf[8] & 0xFF;
                if (cmd == 0x04 || cmd == 0x12) return 1;
                if (cmd == 0x00 && buf.length <= 10) return 2;
            }
            return 0;
        }

        void flush(boolean force) {
            byte[] chunk = null;
            int pings = 0;
            int meters = 0;
            String ip = lastIp;
            synchronized (lock) {
                if (outBuf.size() > 0) {
                    chunk = outBuf.toByteArray();
                    outBuf.reset();
                    pings = pendingPings.getAndSet(0);
                    meters = pendingMeters.getAndSet(0);
                } else {
                    int p = pendingPings.get();
                    int m = pendingMeters.get();
                    long now = System.currentTimeMillis();
                    if ((p > 0 || m > 0) && (force || now - lastFilterOnlyEmitMs >= 450L)) {
                        pings = pendingPings.getAndSet(0);
                        meters = pendingMeters.getAndSet(0);
                        lastFilterOnlyEmitMs = now;
                    }
                }
            }
            if ((chunk != null && chunk.length > 0) || pings > 0 || meters > 0) {
                emitData(dir, chunk, pings, meters, ip);
            }
        }
    }

    /* ---------------- Android Service Lifecycle ---------------- */

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            releaseLocksAndStopForeground();
            stopSelf();
            return START_NOT_STICKY;
        }

        acquireLocks();
        startForegroundSafe(
                "Qu-24 TCP Proxy Aktif (51325)",
                "0.0.0.0:" + listenPort + " → " + (targetHost.isEmpty() ? "Qu-24" : targetHost) + ":" + targetPort
        );
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        releaseLocksAndStopForeground();
        if (instance == this) instance = null;
        super.onDestroy();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "Qu-24 TCP Proxy",
                        NotificationManager.IMPORTANCE_LOW
                );
                ch.setDescription("iPad Qu-Pad <-> Qu-24 canlı TCP 51325 köprüsünü arka planda aktif tutar.");
                ch.setShowBadge(false);
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.createNotificationChannel(ch);
            } catch (Exception e) {
                Log.w(TAG, "createNotificationChannel failed: " + e.getMessage());
            }
        }
    }

    /**
     * POST_NOTIFICATIONS izni reddedilmiş olsa bile startForeground() kesintisiz çalışır.
     */
    private void startForegroundSafe(String title, String text) {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

            Notification notif = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setOngoing(true)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setContentIntent(pi)
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                    return;
                } catch (Throwable t) {
                    Log.w(TAG, "startForeground(DATA_SYNC) fallback: " + t.getMessage());
                }
            }
            startForeground(NOTIF_ID, notif);
        } catch (Throwable t) {
            // POST_NOTIFICATIONS reddi veya OEM kısıtlamasında bile soket çalışmaya devam eder
            Log.w(TAG, "startForegroundSafe warning (proxy keeps running): " + t.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void acquireLocks() {
        try {
            PowerManager pm = (PowerManager) getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (wakeLock == null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NextGenMix:QuProxyWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
                if (!wakeLock.isHeld()) wakeLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "WakeLock acquire failed: " + e.getMessage());
        }
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                if (wifiLock == null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "NextGenMix:QuProxyWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
                if (!wifiLock.isHeld()) wifiLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "WifiLock acquire failed: " + e.getMessage());
        }
    }

    private void releaseLocksAndStopForeground() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Exception ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
    }
}
