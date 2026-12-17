import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fuelme/main.dart';

void main() {
  testWidgets('scanner returns one valid code with leading zeros', (
    tester,
  ) async {
    String? result;
    late void Function(String) detect;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                result = await Navigator.of(context).push<String>(
                  MaterialPageRoute(
                    builder: (_) => ScannerPage(
                      scannerBuilder: (callback) {
                        detect = callback;
                        return const SizedBox();
                      },
                    ),
                  ),
                );
              },
              child: const Text('Odpri'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Odpri'));
    await tester.pumpAndSettle();
    detect('invalid');
    await tester.pump();
    expect(find.text('Skeniranje kode'), findsOneWidget);
    detect('0012345678905');
    detect('9999999999999');
    await tester.pumpAndSettle();
    expect(result, '0012345678905');
    expect(find.text('Odpri'), findsOneWidget);
  });

  testWidgets('manual fallback closes scanner without a code', (tester) async {
    String? result = 'unchanged';
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                result = await Navigator.of(context).push<String>(
                  MaterialPageRoute(
                    builder: (_) =>
                        ScannerPage(scannerBuilder: (_) => const SizedBox()),
                  ),
                );
              },
              child: const Text('Odpri'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Odpri'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('manualEntry')));
    await tester.pumpAndSettle();
    expect(result, isNull);
  });
}
