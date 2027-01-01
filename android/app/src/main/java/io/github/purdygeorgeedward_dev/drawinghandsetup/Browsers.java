package io.github.purdygeorgeedward_dev.drawinghandsetup;

import java.util.LinkedHashMap;
import java.util.Map;

/** Package names, checked 2027-01-01. Keep in step with the queries list in AndroidManifest.xml. */
final class Browsers {
    static final Map<String, String> PACKAGES = new LinkedHashMap<>();
    static {
        PACKAGES.put("quetta", "net.quetta.browser"); // Google Play listing
        PACKAGES.put("nightly", "org.mozilla.fenix"); // Google Play listing; Fenix build.gradle
        PACKAGES.put("titanium", "io.github.jqssun.helium"); // args.gn in its repo (it used to be called Helium)
        PACKAGES.put("iceraven", "io.github.forkmaintainers.iceraven"); // build.gradle in its repo
    }

    /** Firefox-based browsers open their own Settings from this link (HomeDeepLinkIntentProcessor). */
    static String settingsLink(String id) {
        switch (id) {
            case "nightly": return "fenix-nightly://settings";
            case "iceraven": return "iceraven://settings";
            default: return null;
        }
    }

    private Browsers() {}
}
