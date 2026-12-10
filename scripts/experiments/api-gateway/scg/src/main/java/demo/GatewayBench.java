package demo;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.gateway.filter.GatewayFilter;
import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.cloud.gateway.filter.ratelimit.RedisRateLimiter;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * Spring Cloud Gateway (WebFlux, Netty) routes for the overhead benchmark:
 *   /plain/**  -> backend, no filters
 *   /jwt-rs/** -> backend after verifying an RS256 JWT (JDK crypto, on the event loop)
 *   /jwt-es/** -> backend after verifying an ES256 JWT
 *   /rl/**     -> backend through the Redis token-bucket RequestRateLimiter (limit set very high)
 *   GET /token/rs and /token/es return a signed token to use in the Authorization header.
 */
@SpringBootApplication
@RestController
public class GatewayBench {

    static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    static final Base64.Decoder DEC = Base64.getUrlDecoder();

    final KeyPair rsa;
    final KeyPair ec;

    public GatewayBench() throws Exception {
        KeyPairGenerator r = KeyPairGenerator.getInstance("RSA");
        r.initialize(2048);
        rsa = r.generateKeyPair();
        KeyPairGenerator e = KeyPairGenerator.getInstance("EC");
        e.initialize(new ECGenParameterSpec("secp256r1"));
        ec = e.generateKeyPair();
    }

    public static void main(String[] args) {
        SpringApplication.run(GatewayBench.class, args);
    }

    @GetMapping("/token/rs")
    String rsToken() throws Exception { return sign("RS256", "SHA256withRSA", rsa); }

    @GetMapping("/token/es")
    String esToken() throws Exception { return sign("ES256", "SHA256withECDSA", ec); }

    String sign(String alg, String jca, KeyPair kp) throws Exception {
        String header = ENC.encodeToString(("{\"alg\":\"" + alg + "\",\"typ\":\"JWT\"}").getBytes());
        String payload = ENC.encodeToString("{\"sub\":\"user-42\",\"aud\":\"orders-api\",\"exp\":1999999999}".getBytes());
        Signature s = Signature.getInstance(jca);
        s.initSign(kp.getPrivate());
        s.update((header + "." + payload).getBytes(StandardCharsets.US_ASCII));
        // Note: a real ES256 JWT uses the raw R||S signature format; DER is fine for this benchmark.
        return header + "." + payload + "." + ENC.encodeToString(s.sign());
    }

    /** Minimal JWT check: signature and expiry. Real gateways also check iss, aud, nbf and key rotation (JWKS). */
    static GatewayFilter jwt(String jca, PublicKey key) {
        return (exchange, chain) -> {
            String auth = exchange.getRequest().getHeaders().getFirst("Authorization");
            try {
                if (auth == null || !auth.startsWith("Bearer ")) throw new SecurityException("no token");
                String[] parts = auth.substring(7).split("\\.");
                Signature v = Signature.getInstance(jca);
                v.initVerify(key);
                v.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
                if (!v.verify(DEC.decode(parts[2]))) throw new SecurityException("bad signature");
                String claims = new String(DEC.decode(parts[1]), StandardCharsets.UTF_8);
                long exp = Long.parseLong(claims.replaceAll(".*\"exp\":(\\d+).*", "$1"));
                if (exp < System.currentTimeMillis() / 1000) throw new SecurityException("expired");
            } catch (Exception e) {
                exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
                return exchange.getResponse().setComplete();
            }
            return chain.filter(exchange);
        };
    }

    @Bean
    RedisRateLimiter redisRateLimiter() {
        return new RedisRateLimiter(1_000_000, 1_000_000, 1); // never limits: we measure the cost of the check
    }

    @Bean
    KeyResolver clientKey() {
        return exchange -> Mono.just(String.valueOf(exchange.getRequest().getHeaders().getFirst("X-Client")));
    }

    @Bean
    RouteLocator routes(RouteLocatorBuilder b, RedisRateLimiter limiter, KeyResolver key,
                        @Value("${backend.uri}") String backend) {
        return b.routes()
            .route("plain", r -> r.path("/plain/**").filters(f -> f.stripPrefix(1)).uri(backend))
            .route("jwt-rs", r -> r.path("/jwt-rs/**")
                .filters(f -> f.stripPrefix(1).filter(jwt("SHA256withRSA", rsa.getPublic()))).uri(backend))
            .route("jwt-es", r -> r.path("/jwt-es/**")
                .filters(f -> f.stripPrefix(1).filter(jwt("SHA256withECDSA", ec.getPublic()))).uri(backend))
            .route("rl", r -> r.path("/rl/**")
                .filters(f -> f.stripPrefix(1).requestRateLimiter(c -> c.setRateLimiter(limiter).setKeyResolver(key)))
                .uri(backend))
            .build();
    }
}
