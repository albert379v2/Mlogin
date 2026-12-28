package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.browser.DetectedProxyExit
import com.example.browser.IpQualityClient
import com.example.data.GeolocationMode
import com.example.data.ProxyConfig
import com.example.data.ProxyType
import com.example.ui.theme.AmberProxy
import com.example.ui.theme.CoralAlert
import com.example.ui.theme.CyberTeal
import com.example.ui.theme.HairlineBorder
import com.example.ui.theme.HighestContainer
import com.example.ui.theme.MidnightSurface
import com.example.ui.theme.ObsidianBg
import com.example.ui.theme.SlateTextMuted
import com.example.ui.theme.SlateTextPrimary
import com.example.ui.theme.SlateTextSecondary
import kotlinx.coroutines.launch
import java.util.Locale

object GeolocationRules {
    fun hasValidCoordinates(lat: Double?, lon: Double?): Boolean =
        lat != null && lon != null &&
            lat.isFinite() && lon.isFinite() &&
            lat in -90.0..90.0 && lon in -180.0..180.0

    fun parseCoordinates(latText: String, lonText: String): Result<Pair<Double, Double>> {
        val lat = latText.trim().replace(',', '.').toDoubleOrNull()
            ?: return Result.failure(IllegalArgumentException("Latitud inválida. Usa un número entre -90 y 90."))
        val lon = lonText.trim().replace(',', '.').toDoubleOrNull()
            ?: return Result.failure(IllegalArgumentException("Longitud inválida. Usa un número entre -180 y 180."))
        if (!lat.isFinite() || lat !in -90.0..90.0) {
            return Result.failure(IllegalArgumentException("La latitud debe estar entre -90 y 90."))
        }
        if (!lon.isFinite() || lon !in -180.0..180.0) {
            return Result.failure(IllegalArgumentException("La longitud debe estar entre -180 y 180."))
        }
        return Result.success(lat to lon)
    }

    fun formatCoordinates(lat: Double, lon: Double): String =
        String.format(Locale.US, "%.4f, %.4f", lat, lon)

    fun formatSummary(
        mode: GeolocationMode,
        lat: Double?,
        lon: Double?,
        hasProxy: Boolean
    ): String {
        val coordsOk = hasValidCoordinates(lat, lon)
        return when (mode) {
            GeolocationMode.BLOCK -> "Bloqueada"
            GeolocationMode.ALLOW -> if (coordsOk) {
                "Permitir · ${formatCoordinates(lat!!, lon!!)}"
            } else if (hasProxy) {
                "Permitir · sin coordenadas (usará GPS real)"
            } else {
                "Permitir · GPS del dispositivo"
            }
            GeolocationMode.PROMPT -> if (coordsOk) {
                "Preguntar · ${formatCoordinates(lat!!, lon!!)}"
            } else {
                "Preguntar por sitio"
            }
        }
    }
}

private enum class GeoSourceMode { IP_BASED, MANUAL }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GeolocationPickerSheet(
    currentMode: GeolocationMode,
    currentLatitude: Double?,
    currentLongitude: Double?,
    proxyConfig: ProxyConfig?,
    onDismiss: () -> Unit,
    onUpdateGeo: (mode: GeolocationMode, lat: Double?, lon: Double?) -> Unit,
    onDetectedFromIp: (DetectedProxyExit) -> String
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val hasValidProxy = proxyConfig != null &&
        proxyConfig.type != ProxyType.DIRECT &&
        proxyConfig.isConfigured
    val hasCoords = GeolocationRules.hasValidCoordinates(currentLatitude, currentLongitude)

    var selectedMode by remember { mutableStateOf(currentMode) }
    var sourceMode by remember { mutableStateOf(GeoSourceMode.IP_BASED) }
    var latText by remember {
        mutableStateOf(
            if (currentLatitude != null && currentLatitude.isFinite()) {
                String.format(Locale.US, "%.6f", currentLatitude)
            } else {
                ""
            }
        )
    }
    var lonText by remember {
        mutableStateOf(
            if (currentLongitude != null && currentLongitude.isFinite()) {
                String.format(Locale.US, "%.6f", currentLongitude)
            } else {
                ""
            }
        )
    }
    var detecting by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf<String?>(null) }
    var feedbackOk by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MidnightSurface,
        contentColor = SlateTextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Geolocalización",
                style = MaterialTheme.typography.titleMedium,
                color = SlateTextPrimary
            )
            Text(
                text = "Controla si los sitios pueden leer la ubicación y si deben recibir las coordenadas de tu proxy o unas manuales.",
                style = MaterialTheme.typography.bodySmall,
                color = SlateTextSecondary
            )

            // Segmented toggle: Preguntar | Permitir | Bloquear
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = ObsidianBg,
                border = BorderStroke(1.dp, HairlineBorder.copy(alpha = 0.6f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    GeolocationMode.entries.forEach { modeOption ->
                        val selected = selectedMode == modeOption
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (selected) HighestContainer else ObsidianBg,
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    selectedMode = modeOption
                                    feedback = null
                                    onUpdateGeo(modeOption, currentLatitude, currentLongitude)
                                }
                                .testTag("geo_mode_${modeOption.name.lowercase()}")
                        ) {
                            Text(
                                text = modeOption.displayName,
                                style = MaterialTheme.typography.labelLarge,
                                color = if (selected) SlateTextPrimary else SlateTextMuted,
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                textAlign = TextAlign.Center,
                                maxLines = 1,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 12.dp, horizontal = 4.dp)
                            )
                        }
                    }
                }
            }

            if (selectedMode == GeolocationMode.BLOCK) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = HighestContainer,
                    border = BorderStroke(1.dp, HairlineBorder.copy(alpha = 0.6f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = "Ubicación bloqueada",
                            style = MaterialTheme.typography.labelLarge,
                            color = CyberTeal
                        )
                        Text(
                            text = "Todos los sitios recibirán permiso denegado sin preguntar ni consultar el GPS del teléfono.",
                            style = MaterialTheme.typography.bodySmall,
                            color = SlateTextSecondary
                        )
                    }
                }
            } else {
                if (hasValidProxy && !hasCoords) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = AmberProxy.copy(alpha = 0.12f),
                        border = BorderStroke(1.dp, AmberProxy.copy(alpha = 0.45f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.WarningAmber,
                                contentDescription = null,
                                tint = AmberProxy,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "Este perfil tiene proxy pero no tiene coordenadas fijadas. Si permites la ubicación, los sitios podrían recibir el GPS real del dispositivo.",
                                style = MaterialTheme.typography.bodySmall,
                                color = SlateTextPrimary
                            )
                        }
                    }
                }

                // Source toggle: Basada en IP | Manual
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = ObsidianBg,
                    border = BorderStroke(1.dp, HairlineBorder.copy(alpha = 0.6f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        val ipSelected = sourceMode == GeoSourceMode.IP_BASED
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (ipSelected) HighestContainer else ObsidianBg,
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    sourceMode = GeoSourceMode.IP_BASED
                                    feedback = null
                                }
                                .testTag("geo_source_ip_based")
                        ) {
                            Text(
                                text = "Basada en IP",
                                style = MaterialTheme.typography.labelLarge,
                                color = if (ipSelected) SlateTextPrimary else SlateTextMuted,
                                fontWeight = if (ipSelected) FontWeight.SemiBold else FontWeight.Normal,
                                textAlign = TextAlign.Center,
                                maxLines = 1,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 12.dp, horizontal = 8.dp)
                            )
                        }
                        val manualSelected = sourceMode == GeoSourceMode.MANUAL
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (manualSelected) HighestContainer else ObsidianBg,
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    sourceMode = GeoSourceMode.MANUAL
                                    feedback = null
                                }
                                .testTag("geo_source_manual")
                        ) {
                            Text(
                                text = "Manual",
                                style = MaterialTheme.typography.labelLarge,
                                color = if (manualSelected) SlateTextPrimary else SlateTextMuted,
                                fontWeight = if (manualSelected) FontWeight.SemiBold else FontWeight.Normal,
                                textAlign = TextAlign.Center,
                                maxLines = 1,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 12.dp, horizontal = 8.dp)
                            )
                        }
                    }
                }

                if (sourceMode == GeoSourceMode.IP_BASED) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = HighestContainer,
                        border = BorderStroke(1.dp, HairlineBorder.copy(alpha = 0.6f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.LocationOn,
                                    contentDescription = null,
                                    tint = if (hasCoords) CyberTeal else AmberProxy,
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    text = if (hasCoords) {
                                        "Coordenadas fijadas: ${
                                            GeolocationRules.formatCoordinates(
                                                currentLatitude!!,
                                                currentLongitude!!
                                            )
                                        }"
                                    } else {
                                        "Sin coordenadas fijadas todavía."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SlateTextPrimary
                                )
                            }

                            if (hasValidProxy) {
                                Button(
                                    onClick = {
                                        detecting = true
                                        feedback = null
                                        scope.launch {
                                            val res = IpQualityClient.fetchExit(proxyConfig)
                                            detecting = false
                                            res.fold(
                                                onSuccess = { detected ->
                                                    val msg = onDetectedFromIp(detected)
                                                    if (detected.hasCoordinates) {
                                                        latText = String.format(Locale.US, "%.6f", detected.latitude)
                                                        lonText = String.format(Locale.US, "%.6f", detected.longitude)
                                                        onUpdateGeo(selectedMode, detected.latitude, detected.longitude)
                                                        feedbackOk = true
                                                        feedback = msg
                                                    } else {
                                                        feedbackOk = false
                                                        feedback = "La salida del proxy no devolvió coordenadas. Puedes escribirlas manualmente."
                                                    }
                                                },
                                                onFailure = { err ->
                                                    feedbackOk = false
                                                    feedback = (err.message
                                                        ?: "No se pudo consultar la IP del proxy.") +
                                                        " No se cambiaron las coordenadas."
                                                }
                                            )
                                        }
                                    },
                                    enabled = !detecting,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = CyberTeal,
                                        contentColor = ObsidianBg
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("geo_detect_from_proxy_button")
                                ) {
                                    if (detecting) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(16.dp),
                                            strokeWidth = 2.dp,
                                            color = ObsidianBg
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Detectando desde el proxy…")
                                    } else {
                                        Text("Detectar desde el proxy")
                                    }
                                }
                            } else {
                                Text(
                                    text = "Configura un proxy válido para detectar coordenadas automáticamente, o usa la pestaña Manual.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SlateTextSecondary
                                )
                            }
                        }
                    }
                } else {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = HighestContainer,
                        border = BorderStroke(1.dp, HairlineBorder.copy(alpha = 0.6f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedTextField(
                                value = latText,
                                onValueChange = {
                                    latText = it
                                    feedback = null
                                },
                                label = { Text("Latitud (-90 a 90)") },
                                placeholder = { Text("Ej. 40.7128") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Decimal
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("geo_latitude_input")
                            )
                            OutlinedTextField(
                                value = lonText,
                                onValueChange = {
                                    lonText = it
                                    feedback = null
                                },
                                label = { Text("Longitud (-180 a 180)") },
                                placeholder = { Text("Ej. -74.0060") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Decimal
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("geo_longitude_input")
                            )
                            Button(
                                onClick = {
                                    GeolocationRules.parseCoordinates(latText, lonText).fold(
                                        onSuccess = { (lat, lon) ->
                                            onUpdateGeo(selectedMode, lat, lon)
                                            feedbackOk = true
                                            feedback = "Coordenadas aplicadas: ${GeolocationRules.formatCoordinates(lat, lon)}"
                                        },
                                        onFailure = { err ->
                                            feedbackOk = false
                                            feedback = err.message ?: "Coordenadas inválidas."
                                        }
                                    )
                                },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = CyberTeal,
                                    contentColor = ObsidianBg
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("geo_apply_manual_button")
                            ) {
                                Text("Aplicar coordenadas")
                            }
                        }
                    }
                }

                if (hasCoords) {
                    OutlinedButton(
                        onClick = {
                            latText = ""
                            lonText = ""
                            onUpdateGeo(selectedMode, null, null)
                            feedbackOk = true
                            feedback = "Coordenadas limpiadas."
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("geo_clear_coords_button")
                    ) {
                        Text(
                            "Limpiar coordenadas",
                            color = SlateTextSecondary
                        )
                    }
                }

                feedback?.let { msg ->
                    val accent = if (feedbackOk) CyberTeal else CoralAlert
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = if (feedbackOk) {
                                Icons.Rounded.Check
                            } else {
                                Icons.Rounded.ErrorOutline
                            },
                            contentDescription = null,
                            tint = accent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = msg,
                            style = MaterialTheme.typography.bodySmall,
                            color = accent
                        )
                    }
                }
            }

            OutlinedButton(
                onClick = onDismiss,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("geo_done_button")
            ) {
                Text("Listo", color = SlateTextPrimary)
            }
            Spacer(modifier = Modifier.height(4.dp))
        }
    }
}
