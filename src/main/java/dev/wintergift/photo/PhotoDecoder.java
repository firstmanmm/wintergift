package dev.wintergift.photo;

import com.twelvemonkeys.imageio.metadata.jpeg.JPEG;
import com.twelvemonkeys.imageio.metadata.jpeg.JPEGSegmentUtil;
import com.twelvemonkeys.imageio.metadata.tiff.TIFF;
import com.twelvemonkeys.imageio.metadata.tiff.TIFFReader;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import javax.imageio.ImageIO;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;

final class PhotoDecoder {
    private static final int MAX_EDGE = 1280;
    private static final long MAX_PIXELS = 48_000_000;

    private PhotoDecoder() {}

    static BufferedImage decode(InputStream stream, String format) throws IOException {
        try (var input = new MemoryCacheImageInputStream(stream)) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new IOException("Unknown image type");
            }
            var reader = readers.next();
            try {
                if (!format.equalsIgnoreCase(reader.getFormatName())) {
                    throw new IOException("Image signature does not match its extension");
                }
                int orientation = format.equals("jpeg") ? orientation(input) : 1;
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                int longest = Math.max(width, height);
                if (width < 1 || height < 1 || longest > 16_384 || (long) width * height > MAX_PIXELS) {
                    throw new IOException("Image dimensions out of bounds");
                }
                var param = reader.getDefaultReadParam();
                int sample = Math.max(1, longest / MAX_EDGE);
                param.setSourceSubsampling(sample, sample, 0, 0);
                double scale = Math.min(1, (double) MAX_EDGE / longest);
                return resize(reader.read(0, param), Math.max(1, (int) Math.round(width * scale)),
                        Math.max(1, (int) Math.round(height * scale)), orientation);
            } finally {
                reader.dispose();
            }
        }
    }

    // Render the phone camera's orientation into the pixels before discarding all metadata.
    private static int orientation(ImageInputStream input) throws IOException {
        try {
            var segments = JPEGSegmentUtil.readSegments(input, JPEG.APP1, "Exif");
            if (!segments.isEmpty()) {
                try (var bytes = segments.getFirst().segmentData()) {
                    bytes.skipNBytes(6); // Exif followed by two NUL bytes
                    try (var exif = new MemoryCacheImageInputStream(bytes)) {
                        var entry = new TIFFReader().read(exif).getEntryById(TIFF.TAG_ORIENTATION);
                        if (entry != null && entry.getValue() instanceof Number value) {
                            return value.intValue();
                        }
                    }
                }
            }
        } catch (IOException | RuntimeException ignored) {
            // A malformed metadata block need not invalidate an otherwise decodable JPEG.
        } finally {
            input.seek(0);
        }
        return 1;
    }

    private static BufferedImage resize(BufferedImage source, int width, int height, int orientation) {
        boolean rotate = orientation >= 5 && orientation <= 8;
        int w = rotate ? height : width, h = rotate ? width : height;
        var result = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        var g = result.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, w, h);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.translate(w / 2.0, h / 2.0);
            switch (orientation) {
                case 2 -> g.scale(-1, 1);
                case 3 -> g.rotate(Math.PI);
                case 4 -> g.scale(1, -1);
                case 5 -> { g.rotate(Math.PI / 2); g.scale(1, -1); }
                case 6 -> g.rotate(Math.PI / 2);
                case 7 -> { g.rotate(Math.PI / 2); g.scale(-1, 1); }
                case 8 -> g.rotate(-Math.PI / 2);
            }
            g.translate(-width / 2.0, -height / 2.0);
            g.drawImage(source, 0, 0, width, height, null);
        } finally {
            g.dispose();
        }
        return result;
    }
}
