@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.radio

import androidx.media3.common.MediaItem
import androidx.media3.common.Metadata
import androidx.media3.common.Player
import androidx.media3.extractor.metadata.icy.IcyInfo
import androidx.media3.extractor.metadata.id3.TextInformationFrame
import java.nio.ByteBuffer
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/** Wykonawca i tytuł przysyłane przez stację. Odtwarzacz stawia nazwę stacji ponad nimi, więc wpisujemy utwór do opisu stacji:
 *  u góry utwór, pod nim stacja (program, powiadomienie, ekran blokady, Android Auto). Dźwięk się przy tym nie przerywa. */
internal class SongTitles(private val player: Player, private val country: () -> String, private val cover: ((String, (android.net.Uri?) -> Unit) -> Unit)? = null, private val logo: () -> android.net.Uri? = { null }) : Player.Listener {
    override fun onMetadata(metadata: Metadata) {
        var icy: String? = null; var artist = ""; var title = ""
        for (i in 0 until metadata.length()) when (val e = metadata[i]) {
            is IcyInfo -> icy = fromIcy(e.rawMetadata, country())
            is TextInformationFrame -> { val v = e.values.firstOrNull().orEmpty(); if (e.id == "TIT2") title = v else if (e.id == "TPE1") artist = v }
        }
        val song = icy ?: if (title.isNotBlank()) listOf(artist, title).filter { it.isNotBlank() }.joinToString(" - ") else return
        show(tidy(song))
    }
    private fun show(song: String) {
        val item: MediaItem = player.currentMediaItem ?: return
        val station = item.mediaMetadata.station?.toString() ?: return
        val top = if (song.isEmpty() || song.equals(station, true)) station else song
        if (item.mediaMetadata.title?.toString() == top) return
        // okładka poprzedniego utworu znika od razu, a nowa pojawia się, gdy się znajdzie
        player.replaceMediaItem(player.currentMediaItemIndex, item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setTitle(top).setArtist(station).setArtworkUri(logo() ?: item.mediaMetadata.artworkUri).build()).build())
        cover?.invoke(if (top == station) "" else top) { uri ->
            val now = player.currentMediaItem
            if (uri != null && now != null && now.mediaMetadata.title?.toString() == top && now.mediaMetadata.station?.toString() == station)
                player.replaceMediaItem(player.currentMediaItemIndex, now.buildUpon().setMediaMetadata(now.mediaMetadata.buildUpon().setArtworkUri(uri).build()).build())
        }
    }
    companion object {
        /** Stacje bez UTF-8 wysyłają polskie i inne litery w dawnych stronach kodowych. */
        fun text(b: ByteArray, cc: String): String = try {
            Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString()
        } catch (e: java.nio.charset.CharacterCodingException) {
            val name = when (cc) { "PL", "CZ", "SK", "HU", "SI", "HR", "RO" -> "windows-1250"; "RU", "UA", "BY", "BG", "RS" -> "windows-1251"; "TR" -> "windows-1254"; else -> "windows-1252" }
            String(b, try { Charset.forName(name) } catch (e: Exception) { Charsets.ISO_8859_1 })
        }
        fun fromIcy(raw: ByteArray, cc: String): String? = Regex("StreamTitle='(.*?)';", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)).find(text(raw, cc))?.groupValues?.get(1)
        fun tidy(s: String): String {
            val t = s.replace(Regex("\\s+"), " ").trim().trim('-', '–', '—', ' ')
            return if (Regex("(unknown|n/a|none|null|undefined|\\.+)", RegexOption.IGNORE_CASE).matches(t)) "" else t
        }
    }
}
