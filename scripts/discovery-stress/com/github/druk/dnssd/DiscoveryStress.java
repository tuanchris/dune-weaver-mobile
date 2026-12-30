package com.github.druk.dnssd; // the library's own package: the native calls are package-private

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Ends table searches while an answer is being delivered, on two threads, as the
 * app does when a scan stops just as a table replies. react-native-zeroconf
 * before 0.17.7 freed the search under the delivery (Play's top crash in 1.5.1,
 * ServiceQueryReply). Run by scripts/check-android-discovery.sh, never shipped.
 */
public final class DiscoveryStress {
    private static final int ROUNDS = 200;

    public static void main(String[] args) throws Exception {
        InternalDNSSD.init("jdns_sd_embedded");
        InternalDNSSD.getInstance();
        CountDownLatch up = new CountDownLatch(1);
        Thread loop = new Thread(() -> {
            int err = DNSSDEmbedded.nativeInit();
            if (err != 0) fail("mDNS did not start: " + err);
            up.countDown();
            DNSSDEmbedded.nativeLoop();
        }, "DNS-SDEmbedded");
        loop.setDaemon(true);
        loop.start();
        if (!up.await(10, TimeUnit.SECONDS)) fail("mDNS did not start in 10 s");

        // A stand-in table on this device, found over its own multicast.
        CountDownLatch registered = new CountDownLatch(1);
        DNSSDRegistration table = InternalDNSSD.register(0, 0, "ci-table", "_http._tcp", null, null, 80, null, new InternalRegisterListener() {
            public void serviceRegistered(DNSSDRegistration r, int flags, byte[] name, byte[] type, byte[] domain) { registered.countDown(); }
            public void operationFailed(DNSSDService s, int code) { fail("register: " + code); }
        });
        if (!registered.await(15, TimeUnit.SECONDS)) fail("the stand-in table did not register in 15 s");

        for (int i = 0; i < ROUNDS; i++) {
            CountDownLatch delivering = new CountDownLatch(1);
            DNSSDService query = InternalDNSSD.queryRecord(0, 0, "ci-table._http._tcp.local.", 33 /* SRV */, 1, new InternalQueryListener() {
                public void queryAnswered(DNSSDService q, int flags, int ifIndex, byte[] name, int type, int cls, byte[] data, int ttl) {
                    delivering.countDown();
                    pause(10); // still inside the native delivery while main stops the search
                }
                public void operationFailed(DNSSDService s, int code) { fail("query: " + code); }
            });
            // No answer means nothing was tested: that must not pass.
            if (!delivering.await(15, TimeUnit.SECONDS)) fail("no answer in round " + i);
            query.stop();
        }
        table.stop();
        pause(500);
        System.out.println("DISCOVERY-STRESS-OK " + ROUNDS);
        Runtime.getRuntime().halt(0);
    }

    private static void pause(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException e) { fail("interrupted"); }
    }

    private static void fail(String why) {
        System.out.println("DISCOVERY-STRESS-FAIL " + why);
        Runtime.getRuntime().halt(1);
    }
}
