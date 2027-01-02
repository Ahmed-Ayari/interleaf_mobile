package app.interleaf.reader;

import java.io.IOException;
import org.junit.Test;
import static org.junit.Assert.*;

public class ClassicsTest {
    @Test public void keepsDirectLinksSeparateFromClassics() throws Exception {
        String url = "https://example.org/file.epub?edition=2";
        assertEquals(url, Classics.source("", url).toString());
        assertEquals("ws-export.wmcloud.org", Classics.source("The_Time_Machine", "").getHost());
        for (String link : new String[]{"", "http://example.org/a", "file:///a.epub",
                "https://user:pass@example.org/book", "https:///a", "https://example.org/a#top"}) {
            try {
                Classics.source("", link);
                fail("Rejected URL expected");
            } catch (IOException expected) {}
        }
        try {
            Classics.source("A", url);
            fail("Ambiguous source accepted");
        } catch (IOException expected) {}
    }

    @Test public void catalogRedirectsStayOnOrigin() throws Exception {
        java.net.URL url = Classics.source("", "https://example.org/catalog/");
        assertEquals("https://example.org/file.epub", Classics.redirect(url, "../file.epub").toString());
        for (String next : new String[]{null, "", "//other.example.org/book", "http://example.org/a",
                "https://example.org:9090/book", "https://user@example.org/book"}) {
            try {
                Classics.redirect(url, next);
                fail("Redirect accepted");
            } catch (IOException expected) {}
        }
    }

    @Test public void rejectsWebPagesAndKeepsClassicsStrict() {
        assertTrue(Classics.accepts("application/epub+zip; charset=utf-8", false));
        assertTrue(Classics.accepts("application/octet-stream", true));
        assertFalse(Classics.accepts("application/octet-stream", false));
        assertFalse(Classics.accepts("text/html", true));
        assertFalse(Classics.accepts(null, true));
    }
}
