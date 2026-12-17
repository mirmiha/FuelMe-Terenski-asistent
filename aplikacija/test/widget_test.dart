import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fuelme/main.dart';

class FakeApi extends Api {
  FakeApi({this.failLogin = false});
  final bool failLogin;
  final calls = <(String, String, Map<String, dynamic>?)>[];

  @override
  Future<Map<String, dynamic>> request(
    String method,
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    calls.add((method, path, body));
    if (path == 'login') {
      if (failLogin) throw ApiException('Napačno geslo.');
      return {'token': 'test-token'};
    }
    if (path.startsWith('products?')) {
      return {
        'products': [
          {'id': 'P001', 'name': 'Testna voda'},
        ],
        'suggestedId': 'P001',
      };
    }
    if (path == 'preview') {
      return {
        'id': 42,
        'stamp': 'test-stamp',
        'lines': [
          {
            'productId': 'P001',
            'productName': 'Testna voda',
            'expiry': '2031-05-01',
            'before': 5,
            'counted': 7,
            'delta': 2,
          },
        ],
      };
    }
    if (path == 'confirm') return {'ok': true};
    if (path == 'stock') {
      return {
        'lines': [
          {
            'productId': 'P001',
            'productName': 'Testna voda',
            'expiry': '2031-05-01',
            'pieces': calls.any((c) => c.$2 == 'confirm') ? 7 : 5,
          },
        ],
      };
    }
    throw StateError('Unexpected request: $method $path');
  }
}

Future<void> login(WidgetTester tester, FakeApi api) async {
  await tester.pumpWidget(FuelMeApp(api: api));
  await tester.enterText(find.byKey(const Key('password')), 'test-password');
  await tester.tap(find.byKey(const Key('login')));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('successful login opens inventory', (tester) async {
    final api = FakeApi();
    await login(tester, api);
    expect(find.byKey(const Key('ean')), findsOneWidget);
    expect(api.token, 'test-token');
    expect(api.calls.first.$1, 'POST');
    expect(api.calls.first.$2, 'login');
    expect(api.calls.first.$3, {'password': 'test-password'});
  });

  testWidgets('failed login shows server error and stays on login', (
    tester,
  ) async {
    final api = FakeApi(failLogin: true);
    await login(tester, api);
    expect(find.text('Napačno geslo.'), findsOneWidget);
    expect(find.byKey(const Key('password')), findsOneWidget);
    expect(api.token, isNull);
  });

  testWidgets('preview requires explicit confirmation before committing', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(900, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = FakeApi();
    await login(tester, api);
    await tester.enterText(find.byKey(const Key('ean')), '0209990000001');
    await tester.tap(find.byKey(const Key('find')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('expiry')));
    await tester.enterText(find.byKey(const Key('expiry')), '2031-05-01');
    await tester.enterText(find.byKey(const Key('pieces')), '7');
    await tester.ensureVisible(find.byKey(const Key('preview')));
    await tester.tap(find.byKey(const Key('preview')));
    await tester.pumpAndSettle();
    expect(api.calls.where((call) => call.$2 == 'confirm'), isEmpty);
    final preview = api.calls.singleWhere((call) => call.$2 == 'preview').$3!;
    expect(preview['product'], 'P001');
    expect(preview['ean'], '0209990000001');
    expect(preview['expiry'], '2031-05-01');
    expect(preview['pieces'], 7);
    expect(preview['token'], matches(RegExp(r'^[0-9a-f]{32}$')));
    expect(find.text('Testna voda'), findsWidgets);
    await tester.tap(find.byKey(const Key('confirm')));
    await tester.pumpAndSettle();
    expect(find.text('7 kos'), findsOneWidget);
    expect(find.text('5 kos'), findsNothing);
    expect(api.calls.singleWhere((call) => call.$2 == 'confirm').$3, {
      'id': 42,
      'stamp': 'test-stamp',
    });
  });
}
