package com.example.browser

import com.example.data.ProfileLocale
import com.example.data.ProxyConfig

/**
 * Data detected from the exit of the proxy the user already chose in the
 * profile form. Only what the form needs: no exact coordinates are kept.
 */
data class DetectedProxyExit(
    val ip: String,
    val country: String,
    val countryCode: String,
    val city: String,
    val timezone: String,
    val latitude: Double? = null,
    val longitude: Double? = null
) {
    val hasCoordinates: Boolean
        get() = latitude != null && longitude != null &&
            latitude.isFinite() && longitude.isFinite() &&
            latitude in -90.0..90.0 && longitude in -180.0..180.0

    fun summaryLabel(): String {
        val place = listOf(city, country).filter { it.isNotBlank() }.joinToString(", ")
        val parts = mutableListOf<String>()
        if (place.isNotBlank()) parts.add(place)
        if (timezone.isNotBlank()) parts.add(timezone)
        if (ip.isNotBlank()) parts.add("IP $ip")
        return parts.joinToString(" · ")
    }
}

/** Result of applying a detection to the form fields, before saving. */
data class AutodetectFormUpdate(
    val timezoneOverride: String,
    val locale: ProfileLocale,
    val localeSuggested: Boolean,
    val message: String,
    val latitude: Double? = null,
    val longitude: Double? = null
)

object ProxyAutodetectRules {

    /**
     * Autodetect only makes sense through a complete proxy. A direct profile
     * must never be "detected" from the device's real IP, and an incomplete
     * proxy must not open any connection at all.
     */
    fun canAutodetect(config: ProxyConfig): Boolean = config.isConfigured

    /**
     * Suggested profile locale for an exit country, limited to the locales
     * the profile form offers. Ambiguous or unmapped countries return null
     * so the form keeps whatever the user had selected.
     */
    fun localeForCountry(countryCode: String): ProfileLocale? =
        when (countryCode.trim().uppercase()) {
            "US", "GB", "AU", "NZ", "IE" -> ProfileLocale.EN_US
            "MX" -> ProfileLocale.ES_MX
            "ES" -> ProfileLocale.ES_ES
            // Spanish-speaking Latin America: closest offered locale.
            "AR", "BO", "CL", "CO", "CR", "CU", "DO", "EC", "GT", "HN",
            "NI", "PA", "PE", "PR", "PY", "SV", "UY", "VE" -> ProfileLocale.ES_MX
            "BR", "PT" -> ProfileLocale.PT_BR
            "FR" -> ProfileLocale.FR_FR
            else -> null
        }

    /**
     * Applies a detection to the current form values. The timezone field is
     * filled only when the exit reported one; the locale changes only when
     * the country maps clearly; coordinates are carried only when valid.
     * Nothing is saved: the user reviews and saves with the normal flow.
     */
    fun applyToForm(
        currentTimezoneOverride: String,
        currentLocale: ProfileLocale,
        detected: DetectedProxyExit
    ): AutodetectFormUpdate {
        val suggestedLocale = localeForCountry(detected.countryCode)
        val newTimezone = detected.timezone.ifBlank { currentTimezoneOverride }
        val message = buildString {
            append("Detectado desde el proxy: ")
            append(detected.summaryLabel().ifBlank { "salida sin datos de ubicación" })
            append(".")
            if (detected.timezone.isBlank()) {
                append(" La salida no reportó zona horaria; ese campo quedó como estaba.")
            }
            if (detected.hasCoordinates) {
                append(" Coordenadas listas para geolocalización.")
            }
            if (suggestedLocale != null) {
                append(" Idioma sugerido: ${suggestedLocale.code}.")
            } else {
                append(" Sin idioma claro para ese país; el idioma quedó como estaba.")
            }
            append(" Revisa y guarda cuando quieras.")
        }
        return AutodetectFormUpdate(
            timezoneOverride = newTimezone,
            locale = suggestedLocale ?: currentLocale,
            localeSuggested = suggestedLocale != null,
            message = message,
            latitude = if (detected.hasCoordinates) detected.latitude else null,
            longitude = if (detected.hasCoordinates) detected.longitude else null
        )
    }
}
