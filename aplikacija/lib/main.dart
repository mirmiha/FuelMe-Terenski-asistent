import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'brand.dart';

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

const apiBase = String.fromEnvironment(
  'API_BASE',
  defaultValue: 'http://127.0.0.1:3000/erp-picklist-test',
);
void main() => runApp(const FuelMeApp());

class Api {
  String? token;
  Future<Map<String, dynamic>> request(
    String method,
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final client = HttpClient();
    try {
      final uri = Uri.parse(
        '${apiBase.replaceAll(RegExp(r'/$'), '')}/api/mobile/$path',
      );
      final request = await client
          .openUrl(method, uri)
          .timeout(const Duration(seconds: 15));
      request.headers.contentType = ContentType.json;
      if (token != null) {
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      if (body != null) request.write(jsonEncode(body));
      final response = await request.close().timeout(
        const Duration(seconds: 15),
      );
      final content = await response
          .transform(utf8.decoder)
          .join()
          .timeout(const Duration(seconds: 15));
      final data = jsonDecode(content) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw ApiException(data['message']?.toString() ?? 'Zahteva ni uspela.');
      }
      return data;
    } on ApiException {
      rethrow;
    } catch (_) {
      throw ApiException(
        'Povezava ni uspela. Preverite povezavo in poskusite znova.',
      );
    } finally {
      client.close(force: true);
    }
  }
}

class ApiException implements Exception {
  final String message;
  ApiException(this.message);
}

class FuelMeApp extends StatelessWidget {
  final Api? api;
  const FuelMeApp({super.key, this.api});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'FuelMe',
    debugShowCheckedModeBanner: false,
    theme: fuelTheme(),
    home: LoginPage(api: api),
  );
}

class LoginPage extends StatefulWidget {
  final Api? api;
  const LoginPage({super.key, this.api});
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final password = TextEditingController();
  late final Api api = widget.api ?? Api();
  bool loading = false;
  String? error;
  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  Future<void> login() async {
    if (loading) return;
    if (password.text.isEmpty) {
      setState(() => error = 'Vnesite geslo.');
      return;
    }
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final data = await api.request('POST', 'login', {
        'password': password.text,
      });
      final token = data['token'];
      if (token is! String || token.isEmpty) {
        throw ApiException('Prijava ni uspela.');
      }
      api.token = token;
      password.clear();
      if (mounted) {
        Navigator.of(
          context,
        ).pushReplacement(MaterialPageRoute(builder: (_) => Shell(api: api)));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 500),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Padding(
                  padding: EdgeInsets.fromLTRB(24, 32, 24, 36),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Wordmark(),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 0, 24, 32),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text.rich(
                        TextSpan(
                          children: [
                            const TextSpan(text: 'TERENSKI '),
                            TextSpan(
                              text: 'ASISTENT',
                              style: heading.copyWith(color: bright),
                            ),
                          ],
                        ),
                        style: heading,
                      ),
                      const SizedBox(height: 10),
                      const Text('Prijavite se za pregled in popis zaloge.'),
                      const SizedBox(height: 28),
                      TextField(
                        key: const Key('password'),
                        controller: password,
                        obscureText: true,
                        onSubmitted: (_) => login(),
                        decoration: const InputDecoration(
                          labelText: 'Geslo',
                          prefixIcon: Icon(Icons.lock_outline),
                        ),
                      ),
                      if (error != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Text(
                            error!,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      const SizedBox(height: 20),
                      FilledButton(
                        key: const Key('login'),
                        onPressed: loading ? null : login,
                        child: Text(loading ? 'Prijavljanje …' : 'Prijava'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class Shell extends StatefulWidget {
  final Api api;
  const Shell({super.key, required this.api});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int tab = 0;
  int stockVersion = 0;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Wordmark(),
      actions: const [
        Padding(
          padding: EdgeInsets.only(right: 20),
          child: Text(
            'Terenski asistent',
            style: TextStyle(
              fontSize: 15,
              color: muted,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      ],
    ),
    body: SafeArea(
      child: IndexedStack(
        index: tab,
        children: [
          InventoryPage(
            api: widget.api,
            onConfirmed: () {
              FocusManager.instance.primaryFocus?.unfocus();
              setState(() {
                stockVersion++;
                tab = 1;
              });
            },
          ),
          StockPage(key: ValueKey(stockVersion), api: widget.api),
        ],
      ),
    ),
    bottomNavigationBar: NavigationBar(
      selectedIndex: tab,
      onDestinationSelected: (value) => setState(() => tab = value),
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.playlist_add_check_outlined),
          selectedIcon: Icon(Icons.playlist_add_check),
          label: 'Inventura',
        ),
        NavigationDestination(
          icon: Icon(Icons.inventory_2_outlined),
          selectedIcon: Icon(Icons.inventory_2),
          label: 'Zaloga',
        ),
      ],
    ),
  );
}

class InventoryPage extends StatefulWidget {
  final Api api;
  final VoidCallback onConfirmed;
  const InventoryPage({
    super.key,
    required this.api,
    required this.onConfirmed,
  });
  @override
  State<InventoryPage> createState() => _InventoryPageState();
}

class _InventoryPageState extends State<InventoryPage> {
  final ean = TextEditingController(),
      search = TextEditingController(),
      expiry = TextEditingController(),
      pieces = TextEditingController();
  List<dynamic>? products;
  Map<String, dynamic>? selected;
  String? error;
  bool loading = false;
  String? entryToken;
  @override
  void dispose() {
    ean.dispose();
    search.dispose();
    expiry.dispose();
    pieces.dispose();
    super.dispose();
  }

  Future<void> scan() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final code = await Navigator.of(context)
        .push<String>(MaterialPageRoute(builder: (_) => const ScannerPage()));
    if (!mounted || code == null) return;
    setState(() {
      ean.text = code;
      products = null;
      selected = null;
      entryToken = null;
      error = null;
    });
  }

  Future<void> find() async {
    final code = ean.text.trim();
    if (!RegExp(r'^(?:[0-9]{8}|[0-9]{12,14})$').hasMatch(code)) {
      setState(() => error = 'EAN mora vsebovati 8 ali 12–14 števk.');
      return;
    }
    setState(() {
      loading = true;
      error = null;
      products = null;
      selected = null;
    });
    try {
      final data = await widget.api.request(
        'GET',
        'products?ean=${Uri.encodeQueryComponent(code)}',
      );
      final list = data['products'] as List<dynamic>;
      if (!mounted) return;
      setState(() {
        products = list;
        final suggested = data['suggestedId'];
        for (final item in list) {
          if (item['id'] == suggested) {
            selected = Map<String, dynamic>.from(item);
            break;
          }
        }
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } catch (_) {
      if (mounted) {
        setState(() => error = 'Podatkov o izdelkih ni bilo mogoče prebrati.');
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> preview() async {
    final count = int.tryParse(pieces.text.trim());
    final date = expiry.text.trim();
    final parsed = DateTime.tryParse(date);
    if (selected == null) {
      setState(() => error = 'Izberite izdelek.');
      return;
    }
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date) ||
        parsed == null ||
        parsed.toIso8601String().substring(0, 10) != date) {
      setState(() => error = 'Vnesite veljaven datum v obliki LLLL-MM-DD.');
      return;
    }
    if (count == null || count < 1 || count > 1000000) {
      setState(() => error = 'Količina mora biti med 1 in 1.000.000.');
      return;
    }
    entryToken ??= List.generate(
      16,
      (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final data = await widget.api.request('POST', 'preview', {
        'product': selected!['id'].toString(),
        'ean': ean.text.trim(),
        'expiry': date,
        'pieces': count,
        'token': entryToken,
      });
      if (!mounted) return;
      final confirmed = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => ReviewPage(api: widget.api, data: data),
        ),
      );
      if (confirmed == true && mounted) {
        setState(() {
          ean.clear();
          search.clear();
          expiry.clear();
          pieces.clear();
          products = null;
          selected = null;
          entryToken = null;
        });
        widget.onConfirmed();
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final query = search.text.trim().toLowerCase();
    final filtered = (products ?? [])
        .where(
          (item) =>
              item['name'].toString().toLowerCase().contains(query) ||
              item['id'].toString().toLowerCase().contains(query),
        )
        .toList();
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text('INVENTURA', semanticsLabel: 'Inventura', style: heading),
        const SizedBox(height: 20),
        OutlinedButton.icon(
          key: const Key('scan'),
          onPressed: loading ? null : scan,
          icon: const Icon(Icons.document_scanner_outlined, color: bright),
          label: const Text('Skeniraj kodo'),
        ),
        const SizedBox(height: 18),
        if (products == null) ...[
          const Row(
            children: [
              Expanded(child: Divider()),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 14),
                child: Text('ali vnesite EAN ročno'),
              ),
              Expanded(child: Divider()),
            ],
          ),
          const SizedBox(height: 18),
        ],
        TextField(
          key: const Key('ean'),
          controller: ean,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'EAN koda',
            prefixIcon: Icon(Icons.barcode_reader),
          ),
          onChanged: (_) {
            if (products != null) {
              setState(() {
                products = null;
                selected = null;
                entryToken = null;
              });
            }
          },
        ),
        const SizedBox(height: 12),
        FilledButton.icon(
          key: const Key('find'),
          onPressed: loading ? null : find,
          icon: const Icon(Icons.search),
          label: const Text('Poišči izdelek'),
        ),
        if (products != null) ...[
          const SizedBox(height: 20),
          Text(
            'Izberite izdelek',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('productSearch'),
            controller: search,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              labelText: 'Išči po imenu ali P-kodi',
              prefixIcon: Icon(Icons.search),
            ),
          ),
          if (selected != null &&
              !filtered.any((item) => item['id'] == selected?['id']))
            ListTile(
              leading: const Icon(Icons.check_circle, color: bright),
              title: Text(selected!['name'].toString()),
              subtitle: Text(selected!['id'].toString()),
            ),
          if (filtered.isEmpty)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Text('Ni ustreznih izdelkov.'),
            ),
          ...filtered.map(
            (item) => ListTile(
              selected: selected?['id'] == item['id'],
              selectedColor: bright,
              key: Key('productSelect_${item['id']}'),
              title: Text(item['name'].toString()),
              subtitle: Text('P-koda: ${item['id']}'),
              trailing: selected?['id'] == item['id']
                  ? const Icon(Icons.check_circle)
                  : null,
              onTap: () => setState(() {
                selected = Map<String, dynamic>.from(item);
                entryToken = null;
              }),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            key: const Key('expiry'),
            controller: expiry,
            keyboardType: TextInputType.datetime,
            decoration: const InputDecoration(
              labelText: 'Rok uporabe (LLLL-MM-DD)',
              hintText: '2027-12-31',
            ),
            onChanged: (_) => entryToken = null,
          ),
          const SizedBox(height: 12),
          TextField(
            key: const Key('pieces'),
            controller: pieces,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Prešteta količina',
              suffixText: 'kos',
            ),
            onChanged: (_) => entryToken = null,
          ),
          const SizedBox(height: 20),
          FilledButton(
            key: const Key('preview'),
            onPressed: loading ? null : preview,
            child: Text(loading ? 'Pripravljam …' : 'Preglej popis'),
          ),
        ],
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(
              error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
      ],
    );
  }
}

/// A separate route ensures the camera is released when returning to entry.
class ScannerPage extends StatefulWidget {
  final Widget Function(void Function(String))? scannerBuilder;
  const ScannerPage({super.key, this.scannerBuilder});
  @override
  State<ScannerPage> createState() => _ScannerPageState();
}

class _ScannerPageState extends State<ScannerPage> {
  bool completed = false;

  void accept(String code) {
    if (completed || !RegExp(r'^(?:[0-9]{8}|[0-9]{12,14})$').hasMatch(code)) {
      return;
    }
    completed = true;
    Navigator.of(context).pop(code);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Skeniranje kode')),
    body: SafeArea(
      child: Column(
        children: [
          Expanded(
            child:
                widget.scannerBuilder?.call(accept) ??
                MobileScanner(
                  onDetect: (capture) {
                    for (final barcode in capture.barcodes) {
                      if (barcode.format == BarcodeFormat.ean8 ||
                          barcode.format == BarcodeFormat.ean13 ||
                          barcode.format == BarcodeFormat.upcA ||
                          barcode.format == BarcodeFormat.itf14) {
                        final code = barcode.rawValue;
                        if (code != null &&
                            RegExp(r'^(?:[0-9]{8}|[0-9]{12,14})$')
                                .hasMatch(code)) {
                          accept(code);
                          break;
                        }
                      }
                    }
                  },
                  errorBuilder: (context, error) => Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        error.errorCode ==
                                MobileScannerErrorCode.permissionDenied
                            ? 'Dostop do kamere ni dovoljen. Dovoljenje lahko spremenite v nastavitvah naprave ali kodo vnesete ročno.'
                            : 'Kamera ni na voljo. Kodo lahko vnesete ročno.',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
                ),
          ),
          const Padding(
            padding: EdgeInsets.fromLTRB(24, 16, 24, 8),
            child: Text('Usmerite kamero v črtno kodo.'),
          ),
          Padding(
            padding: const EdgeInsets.only(bottom: 20),
            child: TextButton(
              key: const Key('manualEntry'),
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Vnesi ročno'),
            ),
          ),
        ],
      ),
    ),
  );
}

class ReviewPage extends StatefulWidget {
  final Api api;
  final Map<String, dynamic> data;
  const ReviewPage({super.key, required this.api, required this.data});
  @override
  State<ReviewPage> createState() => _ReviewPageState();
}

class _ReviewPageState extends State<ReviewPage> {
  bool loading = false;
  String? error;
  Future<void> confirm() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      await widget.api.request('POST', 'confirm', {
        'id': widget.data['id'],
        'stamp': widget.data['stamp'],
      });
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('Popis je potrjen.')));
        Navigator.of(context).pop(true);
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = widget.data['lines'] as List<dynamic>;
    return Scaffold(
      appBar: AppBar(title: const Wordmark()),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const Text(
              'PREGLED POPISA',
              semanticsLabel: 'Pregled popisa',
              style: heading,
            ),
            const SizedBox(height: 8),
            const Text(
              'Vnos je shranjen v odprtem popisu. Vrnitev ga ne izbriše. Dodatni vnosi za isti rok se seštejejo.',
            ),
            const SizedBox(height: 16),
            ...lines.map(
              (line) => Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        line['productName'].toString(),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'P-koda: ${line['productId']}  ·  Rok: ${line['expiry'] ?? '–'}',
                      ),
                      const SizedBox(height: 12),
                      Text(
                        'Prej: ${line['before'] ?? '–'}    Prešteto: ${line['counted']}    Razlika: ${line['delta']}',
                      ),
                    ],
                  ),
                ),
              ),
            ),
            if (error != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('confirm'),
              onPressed: loading ? null : confirm,
              child: Text(
                loading
                    ? 'Potrjujem …'
                    : error == null
                    ? 'Potrdi popis'
                    : 'Poskusi znova',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class StockPage extends StatefulWidget {
  final Api api;
  const StockPage({super.key, required this.api});
  @override
  State<StockPage> createState() => _StockPageState();
}

class _StockPageState extends State<StockPage> {
  List<dynamic>? lines;
  String? error;
  bool loading = false;
  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final data = await widget.api.request('GET', 'stock');
      if (mounted) setState(() => lines = data['lines'] as List<dynamic>);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } catch (_) {
      if (mounted) setState(() => error = 'Zaloge ni bilo mogoče prebrati.');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      Row(
        children: [
          const Expanded(
            child: Text('ZALOGA', semanticsLabel: 'Zaloga', style: heading),
          ),
          IconButton(
            key: const Key('stockRefresh'),
            tooltip: 'Osveži zalogo',
            onPressed: loading ? null : refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      const SizedBox(height: 6),
      const Text('Trenutno stanje po izdelkih in roku uporabe.'),
      const SizedBox(height: 20),
      if (loading) const Center(child: CircularProgressIndicator()),
      if (error != null) ...[
        Text(
          error!,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
        TextButton(onPressed: refresh, child: const Text('Poskusi znova')),
      ],
      if (!loading && error == null && lines != null && lines!.isEmpty)
        const Text('Zaloga je prazna.'),
      if (lines != null)
        ...lines!.map(
          (line) => Card(
            child: ListTile(
              title: Text(line['productName'].toString()),
              subtitle: Text(
                'P-koda: ${line['productId']}  ·  Rok: ${line['expiry'] ?? '–'}',
              ),
              trailing: Text(
                '${line['pieces']} kos',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  color: bright,
                  fontSize: 20,
                ),
              ),
            ),
          ),
        ),
    ],
  );
}
