package app.openhybrid.android

/**
 * Converts HTML file-input accept filters into MIME types understood by
 * Android's ACTION_OPEN_DOCUMENT contract.
 *
 * WebView can surface extension tokens such as `.json` and `.fit`, but
 * ActivityResultContracts.OpenDocument accepts MIME types only.
 *
 * A JSON BACKUP must never be greyed out: providers disagree about its label
 * (Drive says application/json, several OEM file managers say
 * application/octet-stream, a text export may say text/plain). Offering all
 * three keeps the one file a user cannot afford to lose selectable; the web
 * importer still validates the contents and refuses a wrong pick with a clear
 * message. Unknown extensions fail open to the picker.
 */
object FileChooserTypes {
    private val MIME_TYPE = Regex("^[a-z0-9!#$&^_.+*-]+/[a-z0-9!#$&^_.+*-]+$")

    fun normalize(rawTypes: Array<out String>?): Array<String> {
        val normalized = mutableListOf<String>()
        var unknownExtension = false

        rawTypes.orEmpty()
            .flatMap { it.split(',') }
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
            .forEach { token ->
                when (token) {
                    ".json" -> normalized += listOf(
                        "application/json",
                        "text/plain",
                        "application/octet-stream",
                    )
                    ".ohb" -> normalized += listOf(
                        "application/vnd.openhybrid.backup",
                        "application/octet-stream",
                    )
                    ".fit" -> normalized += listOf(
                        "application/vnd.ant.fit",
                        "application/octet-stream",
                    )
                    else -> when {
                        token.startsWith('.') -> unknownExtension = true
                        MIME_TYPE.matches(token) -> normalized += token
                    }
                }
            }

        if (unknownExtension || normalized.isEmpty()) return arrayOf("*/*")
        return normalized.distinct().toTypedArray()
    }
}
