package io.github.jkusa87art.radio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Te same przykłady, na których sprawdzany jest shared/core.js. */
class SongTest {
    @Test fun songOrNot() {
        val l = File("../../tests/piosenki.txt").readLines().filter { it.isNotBlank() && !it.startsWith("#") }; assertTrue(l.size > 20)
        for (x in l) { val (ok, station, title) = x.split("|", limit = 3); assertEquals(x, ok == "1", SongTitles.isSong(title, station)) }
    }
}
