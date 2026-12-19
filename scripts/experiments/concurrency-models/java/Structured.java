// Structured concurrency (preview in JDK 25, final in JDK 28) and scoped values (final in JDK 25).
//   java --enable-preview --source 25 Structured.java
// In JDK 28 the same code runs without --enable-preview; join() then throws ExecutionException
// instead of StructuredTaskScope.FailedException.
import java.util.concurrent.StructuredTaskScope;
import java.util.concurrent.StructuredTaskScope.Subtask;

public class Structured {
    static final ScopedValue<String> REQUEST_ID = ScopedValue.newInstance();

    record User(String name) {}
    record Order(int id) {}

    static User findUser(String id) throws InterruptedException {
        Thread.sleep(100);
        System.out.println("  findUser sees request " + REQUEST_ID.get() + " on " + Thread.currentThread());
        return new User("u-" + id);
    }
    static Order fetchOrder(String id, boolean fail) throws InterruptedException {
        Thread.sleep(fail ? 20 : 150);
        if (fail) throw new IllegalStateException("order service down");
        return new Order(42);
    }

    static String handle(String userId, boolean fail) throws Exception {
        try (var scope = StructuredTaskScope.open()) {
            Subtask<User> user = scope.fork(() -> findUser(userId));
            Subtask<Order> order = scope.fork(() -> fetchOrder(userId, fail));
            scope.join();
            return user.get() + " " + order.get();
        }
    }

    public static void main(String[] a) throws Exception {
        ScopedValue.where(REQUEST_ID, "req-1").call(() -> {
            long t0 = System.nanoTime();
            System.out.println("ok:     " + handle("7", false) + " in " + (System.nanoTime() - t0) / 1_000_000 + " ms");
            t0 = System.nanoTime();
            try { handle("7", true); }
            catch (Exception e) {
                System.out.println("failed: " + e.getClass().getSimpleName() + " (" + e.getCause().getMessage() + ") after "
                        + (System.nanoTime() - t0) / 1_000_000 + " ms; findUser was cancelled, not awaited");
            }
            return null;
        });
    }
}
