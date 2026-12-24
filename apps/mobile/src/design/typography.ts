import type { TextStyle } from 'react-native';

/**
 * Pristino uses IBM Plex Sans for interface copy and IBM Plex Mono only for
 * machine-facing data: hashes, lot codes, measurements and step counters.
 */
export const plexFonts = {
  sansRegular: 'IBMPlexSans_400Regular',
  sansMedium: 'IBMPlexSans_500Medium',
  sansSemiBold: 'IBMPlexSans_600SemiBold',
  sansBold: 'IBMPlexSans_700Bold',
  monoRegular: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
  monoSemiBold: 'IBMPlexMono_600SemiBold',
} as const;

const monoStyleKeys = /(code|mono|hash|credential|statValue|metricValue|manifestValue|workflowNumber|number|step|figure|caption|lotTitle)/i;

export function applyPlexTypography<T extends Record<string, unknown>>(raw: T): T {
  const styled: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      styled[key] = value;
      continue;
    }

    const style = value as TextStyle;
    if (typeof style.fontSize !== 'number') {
      styled[key] = value;
      continue;
    }

    const weight = Number(style.fontWeight ?? '400');
    const mono = monoStyleKeys.test(key);
    const fontFamily = mono
      ? weight >= 600
        ? plexFonts.monoSemiBold
        : weight >= 500
          ? plexFonts.monoMedium
          : plexFonts.monoRegular
      : weight >= 700
        ? plexFonts.sansBold
        : weight >= 600
          ? plexFonts.sansSemiBold
          : weight >= 500
            ? plexFonts.sansMedium
            : plexFonts.sansRegular;

    styled[key] = { ...style, fontFamily };
  }

  return styled as T;
}
