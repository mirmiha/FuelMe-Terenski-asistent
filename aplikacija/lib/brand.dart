import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const ink = Color(0xff0c0b0a);
const near = Color(0xff141210);
const charcoal = Color(0xff1a1714);
const orange = Color(0xffe8621a);
const bright = Color(0xffff7a2e);
const paper = Color(0xfff7f5f2);
const muted = Color(0xffb7ada4);
const edge = Color(0xff463d35);
const heading = TextStyle(
  fontFamily: 'BarlowCondensed',
  fontWeight: FontWeight.w900,
  height: 1.04,
  color: paper,
  fontSize: 44,
);
const action = TextStyle(
  fontFamily: 'Barlow',
  fontWeight: FontWeight.w700,
  fontSize: 17,
);

ThemeData fuelTheme() {
  const scheme = ColorScheme.dark(
    primary: bright,
    onPrimary: ink,
    secondary: bright,
    onSecondary: ink,
    surface: ink,
    onSurface: paper,
    onSurfaceVariant: muted,
    outline: edge,
    outlineVariant: edge,
    surfaceContainer: near,
    surfaceContainerHighest: charcoal,
    error: Color(0xffffa38b),
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    fontFamily: 'Barlow',
  );
  OutlineInputBorder border(Color color, [double width = 1]) =>
      OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: color, width: width),
      );
  return base.copyWith(
    scaffoldBackgroundColor: ink,
    textTheme: base.textTheme.copyWith(
      bodyMedium: base.textTheme.bodyMedium!.copyWith(
        fontSize: 16,
        color: muted,
        height: 1.4,
      ),
      titleMedium: base.textTheme.titleMedium!.copyWith(
        fontWeight: FontWeight.bold,
        fontSize: 18,
      ),
      headlineMedium: heading,
      headlineSmall: heading.copyWith(fontSize: 34),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: ink,
      foregroundColor: paper,
      centerTitle: false,
      titleSpacing: 20,
      toolbarHeight: 70,
      scrolledUnderElevation: 0,
      systemOverlayStyle: SystemUiOverlayStyle.light,
      titleTextStyle: TextStyle(
        fontFamily: 'Barlow',
        color: paper,
        fontSize: 21,
        fontWeight: FontWeight.bold,
      ),
      shape: Border(bottom: BorderSide(color: Color(0x24ffffff))),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: charcoal,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 18),
      labelStyle: const TextStyle(color: muted),
      prefixIconColor: muted,
      enabledBorder: border(const Color(0xff75685c)),
      border: border(edge),
      focusedBorder: border(bright, 2),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 54),
        backgroundColor: orange,
        foregroundColor: ink,
        textStyle: action,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 52),
        foregroundColor: paper,
        side: const BorderSide(color: edge),
        textStyle: action,
      ),
    ),
    cardTheme: CardThemeData(
      color: charcoal,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 14),
      shape: RoundedRectangleBorder(
        side: const BorderSide(color: edge),
        borderRadius: BorderRadius.circular(16),
      ),
    ),
    listTileTheme: const ListTileThemeData(
      iconColor: bright,
      subtitleTextStyle: TextStyle(
        fontFamily: 'Barlow',
        color: muted,
        fontSize: 15,
      ),
      titleTextStyle: TextStyle(
        fontFamily: 'Barlow',
        fontSize: 18,
        fontWeight: FontWeight.bold,
        color: paper,
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: near,
      height: 74,
      indicatorColor: const Color(0xff422311),
      elevation: 0,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? bright : muted,
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontFamily: 'Barlow',
          fontSize: 14,
          fontWeight: FontWeight.bold,
          color: states.contains(WidgetState.selected) ? bright : muted,
        ),
      ),
    ),
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: paper,
      contentTextStyle: TextStyle(
        fontFamily: 'Barlow',
        color: ink,
        fontWeight: FontWeight.bold,
        fontSize: 16,
      ),
    ),
  );
}

class Wordmark extends StatelessWidget {
  const Wordmark({super.key});
  @override
  Widget build(BuildContext context) => SizedBox(
    width: 124,
    height: 42,
    child: ClipRect(
      child: OverflowBox(
        minWidth: 168,
        maxWidth: 168,
        minHeight: 168,
        maxHeight: 168,
        child: Image.asset('assets/logo.png', semanticLabel: 'FuelMe'),
      ),
    ),
  );
}
