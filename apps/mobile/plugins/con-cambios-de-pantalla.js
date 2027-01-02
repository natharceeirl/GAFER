const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * H-030: si Android recrea la actividad con la app abierta, expo-image-picker pierde su conexión con ella y la cámara y la
 * galería dejan de abrir. Con estos cambios la actividad se conserva y React Native vuelve a dibujar los textos con el
 * tamaño nuevo.
 */
const CAMBIOS = ['fontScale', 'density', 'locale'];

/** Agrega los cambios que falten a los que la plantilla de Expo ya maneja. */
function agregarCambios(actuales = '') {
  return [...new Set([...actuales.split('|').filter(Boolean), ...CAMBIOS])].join('|');
}

const conCambiosDePantalla = (config) =>
  withAndroidManifest(config, (mod) => {
    const actividad = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    actividad.$['android:configChanges'] = agregarCambios(actividad.$['android:configChanges']);
    return mod;
  });

module.exports = conCambiosDePantalla;
module.exports.agregarCambios = agregarCambios;
