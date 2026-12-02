package com.nextgenmix.controller;

import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;

public class MainActivity extends BridgeActivity {
    private DatagramSocket udpSocket;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            udpSocket = new DatagramSocket();
            udpSocket.setBroadcast(true);
        } catch (Exception e) {
            e.printStackTrace();
        }

        WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new UdpBridge(), "NativeUdp");
        startListener(webView);
    }

    private void startListener(WebView webView) {
        new Thread(() -> {
            byte[] buf = new byte[4096];
            while (udpSocket != null && !udpSocket.isClosed()) {
                try {
                    DatagramPacket packet = new DatagramPacket(buf, buf.length);
                    udpSocket.receive(packet);
                    byte[] data = new byte[packet.getLength()];
                    System.arraycopy(packet.getData(), 0, data, 0, packet.getLength());
                    String b64 = Base64.encodeToString(data, Base64.NO_WRAP);
                    runOnUiThread(() -> webView.evaluateJavascript(
                            "window.onNativeOscPacket && window.onNativeOscPacket('" + b64 + "');", null
                    ));
                } catch (Exception ignored) {}
            }
        }).start();
    }

    public class UdpBridge {
        @JavascriptInterface
        public void sendBase64(String host, int port, String base64Data) {
            new Thread(() -> {
                try {
                    if (udpSocket == null || udpSocket.isClosed()) {
                        udpSocket = new DatagramSocket();
                    }
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    InetAddress addr = InetAddress.getByName(host);
                    DatagramPacket packet = new DatagramPacket(bytes, bytes.length, addr, port);
                    udpSocket.send(packet);
                } catch (Exception e) {
                    e.printStackTrace();
                }
            }).start();
        }
    }

    @Override
    public void onDestroy() {
        if (udpSocket != null && !udpSocket.isClosed()) {
            udpSocket.close();
        }
        super.onDestroy();
    }
}