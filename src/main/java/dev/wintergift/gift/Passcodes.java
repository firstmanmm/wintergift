package dev.wintergift.gift;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

final class Passcodes {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int ITERATIONS = 600_000;

    private Passcodes() {}

    static String hash(String passcode) {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        var encoder = Base64.getEncoder().withoutPadding();
        return "pbkdf2-sha256:" + ITERATIONS + ":" + encoder.encodeToString(salt)
                + ":" + encoder.encodeToString(derive(passcode, salt, ITERATIONS));
    }

    static boolean matches(String passcode, String encoded) {
        String[] parts = encoded.split(":");
        var decoder = Base64.getDecoder();
        byte[] candidate = derive(passcode, decoder.decode(parts[2]), Integer.parseInt(parts[1]));
        return MessageDigest.isEqual(decoder.decode(parts[3]), candidate);
    }

    private static byte[] derive(String passcode, byte[] salt, int iterations) {
        var spec = new PBEKeySpec(passcode.toCharArray(), salt, iterations, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 key derivation unavailable", e);
        } finally {
            spec.clearPassword();
        }
    }
}
