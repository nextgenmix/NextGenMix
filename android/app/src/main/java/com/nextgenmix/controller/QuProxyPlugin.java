package com.nextgenmix.controller;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * [GEÇİCİ GELİŞTİRİCİ] Capacitor 6 Native Eklentisi: QuProxy
 * - WebView'dan Android OS seviyesinde 0.0.0.0:51325 TCP ServerSocket açar (QuProxyService).
 * - iPad (Qu-Pad) <-> Qu-24 çift yönlü paket akışını 'proxyState' ve 'proxyData' event'leriyle aktarır.
 */
@CapacitorPlugin(name = "QuProxy")
public class QuProxyPlugin extends Plugin {
    private final ExecutorService opExecutor = Executors.newSingleThreadExecutor();
    private QuProxyService.ProxyEventListener serviceListener;

    @Override
    public void load() {
        super.load();
        serviceListener = new QuProxyService.ProxyEventListener() {
            @Override
            public void onState(String state, String info, String clientIp, int activeClients) {
                JSObject ret = new JSObject();
                ret.put("state", state);
                ret.put("info", info);
                ret.put("clientIp", clientIp);
                ret.put("activeClients", activeClients);
                ret.put("running", QuProxyService.isRunning());
                ret.put("localIp", QuProxyService.findLocalIpv4());
                ret.put("listenPort", QuProxyService.getListenPort());
                ret.put("auxListenPort", QuProxyService.getAuxListenPort());
                notifyListeners("proxyState", ret);
            }

            @Override
            public void onData(String dir, int port, String base64, String hexPreview, int len, String clientIp, int filteredPings, int filteredMeters) {
                JSObject ret = new JSObject();
                ret.put("dir", dir);
                ret.put("port", port);
                ret.put("base64", base64);
                ret.put("hex", hexPreview);
                ret.put("len", len);
                ret.put("clientIp", clientIp);
                ret.put("filteredPings", filteredPings);
                ret.put("filteredMeters", filteredMeters);
                notifyListeners("proxyData", ret);
            }
        };
        QuProxyService.addListener(serviceListener);
    }

    @Override
    protected void handleOnDestroy() {
        if (serviceListener != null) {
            QuProxyService.removeListener(serviceListener);
            serviceListener = null;
        }
        opExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void startProxy(PluginCall call) {
        final String targetHost = call.getString("targetHost", "").trim();
        final int listenPort = call.getInt("listenPort", 51325);
        final int targetPort = call.getInt("targetPort", 51325);
        final boolean filterMeters = call.getBoolean("filterMeters", true);

        if (targetHost.isEmpty()) {
            call.reject("Qu-24 IP adresi boş olamaz");
            return;
        }

        opExecutor.execute(() -> {
            // Eğer ana mikser istemcisi (MainActivity) o sırada doğrudan Qu-24'e bağlıysa temizçe kes
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).disconnectDirectMixerTcpForProxy();
            }

            QuProxyService.StartResult res = QuProxyService.startEngine(
                    getContext(),
                    targetHost,
                    listenPort,
                    targetPort,
                    filterMeters
            );
            JSObject ret = new JSObject();
            ret.put("ok", res.ok);
            ret.put("error", res.error);
            ret.put("localIp", res.localIp);
            ret.put("bindAddress", "0.0.0.0");
            ret.put("listenPort", res.listenPort);
            ret.put("auxListenPort", res.auxListenPort);
            ret.put("targetHost", res.targetHost);
            ret.put("targetPort", res.targetPort);
            ret.put("auxTargetPort", res.auxTargetPort);
            ret.put("filterMeters", filterMeters);
            if (res.ok) {
                call.resolve(ret);
            } else {
                call.reject(res.error != null && !res.error.isEmpty() ? res.error : "Proxy başlatılamadı");
            }
        });
    }

    @PluginMethod
    public void stopProxy(PluginCall call) {
        opExecutor.execute(() -> {
            QuProxyService.stopEngine(getContext());
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("running", false);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void setFilterMeters(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", true);
        QuProxyService.setFilterMeters(enabled);
        JSObject ret = new JSObject();
        ret.put("filterMeters", QuProxyService.isFilterMeters());
        call.resolve(ret);
    }

    @PluginMethod
    public void getLocalIp(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ip", QuProxyService.findLocalIpv4());
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("running", QuProxyService.isRunning());
        ret.put("activeClients", QuProxyService.getActiveClientCount());
        ret.put("clientIp", QuProxyService.getLastClientIp());
        ret.put("localIp", QuProxyService.findLocalIpv4());
        ret.put("listenPort", QuProxyService.getListenPort());
        ret.put("targetHost", QuProxyService.getTargetHost());
        ret.put("targetPort", QuProxyService.getTargetPort());
        ret.put("filterMeters", QuProxyService.isFilterMeters());
        call.resolve(ret);
    }
}
