package io.github.jkusa87art.radio

import java.net.URI
import java.util.Locale

internal object StreamPolicy {
    fun allowed(value: String, allowHttp: Boolean): Boolean {
        if (value.length > 8192 || value.any { it.isWhitespace() || it.isISOControl() || it == '\\' }) return false
        return try {
            val u = URI(value)
            val h = u.host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
            (u.scheme.equals("https", true) || allowHttp && u.scheme.equals("http", true)) &&
                u.userInfo == null && u.fragment == null && h != "localhost" && !h.endsWith(".localhost") &&
                h != "0.0.0.0" && !h.startsWith("127.") && !h.startsWith("169.254.") &&
                h != "[::]" && h != "[::1]" && !h.startsWith("[::ffff:") && !Regex("^\\[fe[89ab]").containsMatchIn(h) && !h.startsWith("[ff")
        } catch (_: Exception) { false }
    }
}
