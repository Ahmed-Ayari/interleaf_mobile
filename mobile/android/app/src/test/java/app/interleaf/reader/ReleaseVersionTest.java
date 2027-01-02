package app.interleaf.reader;

import org.junit.Test;
import static org.junit.Assert.*;

public class ReleaseVersionTest {
    @Test public void comparesStableVersionsNumerically() {
        assertTrue(ReleaseVersion.newer("1.10.0", "1.9.9"));
        assertTrue(ReleaseVersion.newer("2.0.0", "1.10.0"));
        assertTrue(ReleaseVersion.newer("1.0.1", "1.0.0"));
        assertTrue(ReleaseVersion.newer("1.4.0", "1.4.0-beta.1"));
        assertFalse(ReleaseVersion.newer("1.3.2", "1.4.0-beta.1"));
        for (String v : new String[]{"1.0.0", "0.9.9", "1.0.1-beta", "1.0", "2.00.0", "../2.0.0",
                "2.0.0.apk", "999999999999.1.2", "", null})
            assertFalse(ReleaseVersion.newer(v, "1.0.0"));
    }
}
