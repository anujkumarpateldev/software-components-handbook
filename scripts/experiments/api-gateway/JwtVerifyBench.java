import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * How much CPU does a gateway spend verifying one JWT? Measures the signature check only
 * (the part that dominates), with the JDK's own crypto, single thread.
 *
 * run: java JwtVerifyBench.java
 */
public class JwtVerifyBench {
    static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    static volatile boolean sink;

    public static void main(String[] args) throws Exception {
        String payload = B64.encodeToString(("{\"sub\":\"user-42\",\"iss\":\"https://auth.example.com\",\"aud\":\"orders-api\","
                + "\"exp\":1999999999,\"scope\":\"orders:read orders:write\"}").getBytes(StandardCharsets.UTF_8));

        // HS256: shared secret, HMAC-SHA256
        byte[] secret = new byte[32];
        new SecureRandom().nextBytes(secret);
        String hsInput = B64.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes()) + "." + payload;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret, "HmacSHA256"));
        byte[] hsSig = mac.doFinal(hsInput.getBytes(StandardCharsets.US_ASCII));
        report("HS256 (HMAC-SHA256) verify", () -> {
            Mac m = Mac.getInstance("HmacSHA256");
            m.init(new SecretKeySpec(secret, "HmacSHA256"));
            return MessageDigest.isEqual(hsSig, m.doFinal(hsInput.getBytes(StandardCharsets.US_ASCII)));
        });

        // RS256: RSA-2048 with SHA-256
        KeyPairGenerator rsaGen = KeyPairGenerator.getInstance("RSA");
        rsaGen.initialize(2048);
        KeyPair rsa = rsaGen.generateKeyPair();
        String rsInput = B64.encodeToString("{\"alg\":\"RS256\",\"typ\":\"JWT\"}".getBytes()) + "." + payload;
        Signature rsSign = Signature.getInstance("SHA256withRSA");
        rsSign.initSign(rsa.getPrivate());
        rsSign.update(rsInput.getBytes(StandardCharsets.US_ASCII));
        byte[] rsSig = rsSign.sign();
        report("RS256 (RSA-2048) verify", () -> {
            Signature v = Signature.getInstance("SHA256withRSA");
            v.initVerify(rsa.getPublic());
            v.update(rsInput.getBytes(StandardCharsets.US_ASCII));
            return v.verify(rsSig);
        });
        report("RS256 (RSA-2048) sign (issuer side)", () -> {
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initSign(rsa.getPrivate());
            s.update(rsInput.getBytes(StandardCharsets.US_ASCII));
            return s.sign().length > 0;
        });

        // ES256: ECDSA P-256 with SHA-256
        KeyPairGenerator ecGen = KeyPairGenerator.getInstance("EC");
        ecGen.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair ec = ecGen.generateKeyPair();
        String esInput = B64.encodeToString("{\"alg\":\"ES256\",\"typ\":\"JWT\"}".getBytes()) + "." + payload;
        Signature esSign = Signature.getInstance("SHA256withECDSA");
        esSign.initSign(ec.getPrivate());
        esSign.update(esInput.getBytes(StandardCharsets.US_ASCII));
        byte[] esSig = esSign.sign();
        report("ES256 (ECDSA P-256) verify", () -> {
            Signature v = Signature.getInstance("SHA256withECDSA");
            v.initVerify(ec.getPublic());
            v.update(esInput.getBytes(StandardCharsets.US_ASCII));
            return v.verify(esSig);
        });

        // EdDSA (Ed25519)
        KeyPair ed = KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        String edInput = B64.encodeToString("{\"alg\":\"EdDSA\",\"typ\":\"JWT\"}".getBytes()) + "." + payload;
        Signature edSign = Signature.getInstance("Ed25519");
        edSign.initSign(ed.getPrivate());
        edSign.update(edInput.getBytes(StandardCharsets.US_ASCII));
        byte[] edSig = edSign.sign();
        report("EdDSA (Ed25519) verify", () -> {
            Signature v = Signature.getInstance("Ed25519");
            v.initVerify(ed.getPublic());
            v.update(edInput.getBytes(StandardCharsets.US_ASCII));
            return v.verify(edSig);
        });
    }

    interface Op { boolean run() throws Exception; }

    static void report(String name, Op op) throws Exception {
        // warm up so the JIT compiles the crypto code paths
        long end = System.nanoTime() + 3_000_000_000L;
        while (System.nanoTime() < end) sink = op.run();
        double best = Double.MAX_VALUE;
        for (int round = 0; round < 5; round++) {
            int n = 0;
            long t0 = System.nanoTime();
            while (System.nanoTime() - t0 < 1_000_000_000L) { sink = op.run(); n++; }
            best = Math.min(best, (System.nanoTime() - t0) / 1000.0 / n);
        }
        System.out.printf("%-38s %8.1f µs/op  (%,.0f per second per core)%n", name, best, 1e6 / best);
    }
}
