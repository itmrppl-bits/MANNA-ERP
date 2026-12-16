import 'package:flutter/material.dart';

import 'api.dart';
import 'job.dart';

/// Manna Floor: the retreading shop-floor app. Pick your stage, pick the tyre, do the work, press Done.
void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.load();
  runApp(const MannaFloor());
}

const blue = Color(0xFF1E4FC2);

class MannaFloor extends StatelessWidget {
  const MannaFloor({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Manna Floor',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: blue, primary: blue),
        useMaterial3: true,
        inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder(), isDense: false),
        filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(56), textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
        outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
      ),
      home: const Start(),
    );
  }
}

/// Decides the first screen: server and sign-in, then the worker's name, then the stages.
class Start extends StatefulWidget {
  const Start({super.key});
  @override
  State<Start> createState() => _StartState();
}

class _StartState extends State<Start> {
  final api = Api.instance;

  @override
  void initState() {
    super.initState();
    api.onSignedOut = () => mounted ? setState(() {}) : null;
  }

  @override
  Widget build(BuildContext context) {
    if (api.server.isEmpty || api.token == null) return SignIn(onDone: () => setState(() {}));
    if (api.workerName.isEmpty) return AskName(onDone: () => setState(() {}));
    return Home(onChange: () => setState(() {}));
  }
}

/* ------------------------------------------------------------------ sign in */

class SignIn extends StatefulWidget {
  const SignIn({super.key, required this.onDone});
  final VoidCallback onDone;
  @override
  State<SignIn> createState() => _SignInState();
}

class _SignInState extends State<SignIn> {
  final server = TextEditingController(text: Api.instance.server);
  final user = TextEditingController();
  final pass = TextEditingController();
  bool busy = false;
  String? error;

  Future<void> go() async {
    if (busy) return;
    setState(() { busy = true; error = null; });
    try {
      await Api.instance.setServer(server.text);
      await Api.instance.signIn(user.text.trim(), pass.text);
      pass.clear();
      widget.onDone();
    } on ApiError catch (e) {
      setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(24), children: [
          const SizedBox(height: 24),
          const Text('Manna Floor', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          const Text('Sign in with your Manna ERP user.', style: TextStyle(fontSize: 16)),
          const SizedBox(height: 24),
          TextField(controller: server, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'Server address', hintText: '192.168.1.20:5000')),
          const SizedBox(height: 14),
          TextField(controller: user, autocorrect: false, decoration: const InputDecoration(labelText: 'User name')),
          const SizedBox(height: 14),
          TextField(controller: pass, obscureText: true, decoration: const InputDecoration(labelText: 'Password'), onSubmitted: (_) => go()),
          if (error != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(error!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 15))),
          const SizedBox(height: 20),
          FilledButton(onPressed: busy ? null : go, child: Text(busy ? 'Signing in…' : 'Sign in')),
        ]),
      ),
    );
  }
}

class AskName extends StatefulWidget {
  const AskName({super.key, required this.onDone});
  final VoidCallback onDone;
  @override
  State<AskName> createState() => _AskNameState();
}

class _AskNameState extends State<AskName> {
  final name = TextEditingController();
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(24), children: [
          const SizedBox(height: 24),
          const Text('Manna Floor', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
          const SizedBox(height: 20),
          const Text('Your name. It is written on every stage you finish.', style: TextStyle(fontSize: 17)),
          const SizedBox(height: 12),
          TextField(controller: name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Your name'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: name.text.trim().isEmpty ? null : () async { await Api.instance.setWorkerName(name.text); widget.onDone(); },
            child: const Text('Start'),
          ),
        ]),
      ),
    );
  }
}

/* --------------------------------------------------------------------- home */

const stages = <int, String>{1: 'Inspection', 2: 'Buffing', 3: 'Skiving', 4: 'Cementing', 5: 'Filling', 6: 'Building', 7: 'Curing'};

class Home extends StatefulWidget {
  const Home({super.key, required this.onChange});
  final VoidCallback onChange;
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  final api = Api.instance;
  List<Map<String, dynamic>>? cards;
  String? error;
  int stage = 2;
  String find = '';

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() => error = null);
    try {
      final res = await api.get('/retread/board');
      setState(() => cards = (res['cards'] as List).cast<Map<String, dynamic>>().where((c) => c['status'] == 'Open').toList());
    } on ApiError catch (e) {
      setState(() => error = e.message);
    }
  }

  bool atStage(Map<String, dynamic> c, int s) => c['stage'] == s || (s == 1 && c['stage'] == 0);

  @override
  Widget build(BuildContext context) {
    final needle = find.trim().toLowerCase();
    final all = cards ?? [];
    final list = needle.isNotEmpty
        ? all.where((c) => '${c['jobNo']} ${c['customerName']} ${c['size']}'.toLowerCase().contains(needle)).toList()
        : all.where((c) => atStage(c, stage)).toList();
    return Scaffold(
      appBar: AppBar(
        backgroundColor: blue,
        foregroundColor: Colors.white,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Manna Floor', style: TextStyle(fontWeight: FontWeight.w700)),
          Text(api.workerName, style: const TextStyle(fontSize: 14)),
        ]),
        actions: [
          PopupMenuButton<String>(
            onSelected: (v) async {
              if (v == 'name') await api.setWorkerName('');
              if (v == 'out') await api.signOut();
              widget.onChange();
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'name', child: Text('Change name')),
              PopupMenuItem(value: 'out', child: Text('Sign out')),
            ],
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          TextField(
            decoration: const InputDecoration(hintText: 'Job card no., customer or size', prefixIcon: Icon(Icons.search)),
            onChanged: (v) => setState(() => find = v),
          ),
          const SizedBox(height: 14),
          if (needle.isEmpty)
            GridView.count(
              crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8, crossAxisSpacing: 8, childAspectRatio: 1.6,
              children: [
                for (final e in stages.entries)
                  _StageButton(label: e.value, count: cards == null ? null : all.where((c) => atStage(c, e.key)).length, on: stage == e.key, onTap: () => setState(() => stage = e.key)),
              ],
            ),
          const SizedBox(height: 14),
          if (error != null) _ErrorBox(error!, onRetry: load),
          if (cards == null && error == null) const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
          if (cards != null && list.isEmpty) Padding(padding: const EdgeInsets.all(28), child: Center(child: Text(needle.isEmpty ? 'No tyres waiting here.' : 'No tyre matches.', style: const TextStyle(fontSize: 16, color: Colors.black54)))),
          for (final c in list)
            Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                title: Text('${c['jobNo']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                subtitle: Text('${c['size'] ?? ''}${(c['brand'] ?? '').toString().isNotEmpty ? ' · ${c['brand']}' : ''}\n${c['customerName'] ?? ''}', style: const TextStyle(fontSize: 15)),
                isThreeLine: true,
                trailing: _ProcessTag(c['process'] as String?),
                onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => JobPage(jobNo: c['jobNo'] as String)));
                  load();
                },
              ),
            ),
        ]),
      ),
    );
  }
}

class _StageButton extends StatelessWidget {
  const _StageButton({required this.label, required this.count, required this.on, required this.onTap});
  final String label;
  final int? count;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return Material(
      color: on ? blue : Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: on ? blue : Colors.black26)),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: on ? Colors.white : Colors.black87)),
            Text(count == null ? '…' : '$count', style: TextStyle(fontSize: 13, color: on ? Colors.white70 : Colors.black54)),
          ]),
        ),
      ),
    );
  }
}

class _ProcessTag extends StatelessWidget {
  const _ProcessTag(this.process);
  final String? process;
  @override
  Widget build(BuildContext context) {
    final hot = process == 'Hot';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: hot ? const Color(0xFFFFEDD5) : const Color(0xFFDBEAFE), borderRadius: BorderRadius.circular(999)),
      child: Text(process ?? '–', style: TextStyle(color: hot ? const Color(0xFF7C2D12) : const Color(0xFF1E40AF), fontWeight: FontWeight.w600)),
    );
  }
}

class _ErrorBox extends StatelessWidget {
  const _ErrorBox(this.message, {this.onRetry});
  final String message;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: const Color(0xFFFEF2F2), border: Border.all(color: const Color(0xFFFECACA)), borderRadius: BorderRadius.circular(10)),
      child: Row(children: [
        Expanded(child: Text(message, style: const TextStyle(color: Color(0xFF991B1B), fontSize: 15))),
        if (onRetry != null) TextButton(onPressed: onRetry, child: const Text('Try again')),
      ]),
    );
  }
}
