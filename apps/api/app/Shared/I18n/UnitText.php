<?php

declare(strict_types=1);

namespace App\Shared\I18n;

/**
 * How a unit's code reads in a message: the counting units are words (pcs reads ፍሬ in Amharic), the measures are symbols and stay as
 * they are, and so does the code of a unit the bakery made itself. The web's twin is lib/useUnitText.ts.
 */
final class UnitText
{
    public static function of(string $code, string $locale): string
    {
        $key = "units.{$code}";
        $text = trans($key, [], $locale);

        return is_string($text) && $text !== $key ? $text : $code;
    }

    /**
     * @return array{en: string, am: string}
     */
    public static function both(string $code): array
    {
        return ['en' => self::of($code, 'en'), 'am' => self::of($code, 'am')];
    }
}
