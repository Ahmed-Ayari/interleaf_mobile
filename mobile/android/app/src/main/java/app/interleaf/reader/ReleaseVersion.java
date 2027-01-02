package app.interleaf.reader;

final class ReleaseVersion {
    private static final String COMPONENT = "(0|[1-9][0-9]{0,8})";
    static boolean valid(String v) {
        return v != null && v.matches(COMPONENT + "[.]" + COMPONENT + "[.]" + COMPONENT);
    }

    static boolean newer(String candidate, String current) {
        boolean beta = current != null && current.matches(".+-beta[.][1-9][0-9]*");
        if (beta) current = current.substring(0, current.lastIndexOf("-beta."));
        if (!valid(candidate) || !valid(current)) return false;
        String[] a = candidate.split("[.]"), b = current.split("[.]");
        for (int i = 0; i < 3; i++) {
            int diff = Integer.parseInt(a[i]) - Integer.parseInt(b[i]);
            if (diff != 0) return diff > 0;
        }
        return beta;
    }
}
