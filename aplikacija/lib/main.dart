import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';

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
      final content = await response.transform(utf8.decoder).join();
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
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff146c60)),
      useMaterial3: true,
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
    ),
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
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(
                  Icons.local_shipping_rounded,
                  size: 56,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(height: 24),
                Text(
                  'FuelMe',
                  style: Theme.of(context).textTheme.headlineLarge
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                const Text('Terenski asistent za pregled in popis zaloge.'),
                const SizedBox(height: 32),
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
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('FuelMe'),
      actions: const [
        Padding(
          padding: EdgeInsets.only(right: 20),
          child: Icon(Icons.local_shipping_outlined),
        ),
      ],
    ),
    body: SafeArea(
      child: IndexedStack(
        index: tab,
        children: [
          InventoryPage(api: widget.api),
          const Center(child: Text('Zaloga')),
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
  const InventoryPage({super.key, required this.api});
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
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ReviewPage(api: widget.api, data: data),
        ),
      );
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
        Text(
          'Inventura',
          style: Theme.of(context).textTheme.headlineMedium
              ?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        const Text('Vnesite črtno kodo in prešteto količino.'),
        const SizedBox(height: 24),
        TextField(
          key: const Key('ean'),
          controller: ean,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'EAN koda',
            prefixIcon: Icon(Icons.qr_code),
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
        OutlinedButton.icon(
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
          if (selected != null)
            Card(
              child: ListTile(
                leading: const Icon(Icons.check_circle),
                title: Text(selected!['name'].toString()),
                subtitle: Text('P-koda: ${selected!['id']}'),
              ),
            ),
          TextField(
            key: const Key('productSearch'),
            controller: search,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              labelText: 'Išči po imenu ali P-kodi',
              prefixIcon: Icon(Icons.search),
            ),
          ),
          if (filtered.isEmpty)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Text('Ni ustreznih izdelkov.'),
            ),
          ...filtered.map(
            (item) => ListTile(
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

class ReviewPage extends StatelessWidget {
  final Api api;
  final Map<String, dynamic> data;
  const ReviewPage({super.key, required this.api, required this.data});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Pregled popisa')),
    body: ListView(
      children: (data['lines'] as List<dynamic>)
          .map(
            (line) => ListTile(
              title: Text(line['productName'].toString()),
              subtitle: Text('${line['expiry']}'),
              trailing: Text('${line['counted']} kos'),
            ),
          )
          .toList(),
    ),
  );
}
