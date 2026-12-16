import 'package:flutter/material.dart';

import 'api.dart';

/// One tyre: inspection, the current stage with "Done", buffing measurements, material, and what was done so far.
class JobPage extends StatefulWidget {
  const JobPage({super.key, required this.jobNo});
  final String jobNo;
  @override
  State<JobPage> createState() => _JobPageState();
}

class _JobPageState extends State<JobPage> {
  final api = Api.instance;
  Map<String, dynamic>? card;
  List<String> stages = [];
  String? loadError;
  bool busy = false;
  ApiError? error;

  final tread = TextEditingController();
  final reason = TextEditingController();
  bool rejecting = false;
  final buff = {for (final k in ['circumference', 'width', 'radius', 'texture']) k: TextEditingController()};

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final res = await api.get('/retread/job-cards/${widget.jobNo}');
      setState(() {
        card = res['card'] as Map<String, dynamic>;
        stages = (res['stages'] as List).cast<String>();
        loadError = null;
      });
    } on ApiError catch (e) {
      setState(() => loadError = e.message);
    }
  }

  Future<void> run(Future<void> Function() fn, String ok, {bool back = true}) async {
    if (busy) return;
    setState(() { busy = true; error = null; });
    try {
      await fn();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(ok)));
      if (back) {
        Navigator.pop(context);
      } else {
        await load();
      }
    } on ApiError catch (e) {
      setState(() => error = e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  String? fieldError(String f) => error?.field == f ? error!.message : null;

  Future<void> inspect(String decision) => run(() async {
        if (card!['stage'] == 0) await api.post('/retread/job-cards/${widget.jobNo}/advance', {});
        await api.put('/retread/job-cards/${widget.jobNo}/inspection', {
          'decision': decision, 'treadLeft': tread.text, 'checks': <String, dynamic>{},
          if (decision == 'reject') 'rejectReason': reason.text,
        });
      }, decision == 'reject' ? '${widget.jobNo} rejected.' : '${widget.jobNo} sent to Buffing.');

  Future<void> done(String stageName) => run(() => api.post('/retread/job-cards/${widget.jobNo}/advance', {
        'operator': api.workerName,
        if (card!['stage'] == 2) 'buffing': {for (final e in buff.entries) e.key: e.value.text},
      }), '$stageName done by ${api.workerName}.');

  @override
  Widget build(BuildContext context) {
    final c = card;
    return Scaffold(
      appBar: AppBar(title: Text(widget.jobNo)),
      body: c == null
          ? Center(child: loadError != null ? Padding(padding: const EdgeInsets.all(20), child: Text(loadError!)) : const CircularProgressIndicator())
          : RefreshIndicator(onRefresh: load, child: _body(c)),
    );
  }

  Widget _body(Map<String, dynamic> c) {
    final stage = c['stage'] as int;
    final status = c['status'] as String;
    final stageName = stage == 0 ? 'Inspection' : (stage < stages.length ? stages[stage] : status);
    final inspecting = status == 'Open' && stage <= 1;
    final onFloor = status == 'Open' && stage >= 2 && stage <= 6;
    final log = (c['stageLog'] as List? ?? []).cast<Map<String, dynamic>>();
    final waiting = (c['materials'] as List? ?? []).cast<Map<String, dynamic>>().where((m) => m['status'] == 'waiting').toList();

    return ListView(padding: const EdgeInsets.all(16), children: [
      Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Table(columnWidths: const {0: IntrinsicColumnWidth()}, children: [
            _row('Tyre', '${c['size'] ?? ''}${(c['brand'] ?? '').toString().isNotEmpty ? ' · ${c['brand']}' : ''}', bold: true),
            _row('Serial', '${c['serial'] ?? '–'}'),
            _row('Pattern', '${(c['pattern'] ?? '').toString().isEmpty ? '–' : c['pattern']}'),
            _row('Process', '${c['process']} cure'),
            _row('Customer', '${c['customerName'] ?? ''}'),
            _row('Now at', stageName, bold: true, color: const Color(0xFF1E4FC2)),
          ]),
        ),
      ),
      if (error != null && error!.field == null) _Alert(error!.message),
      if (waiting.isNotEmpty)
        _Alert('Waiting for material: ${waiting.map((m) => '${m['qty']} ${m['uom'] ?? ''} ${m['itemCode']} (Production Order ${m['productionOrder']})').join(', ')}', amber: true),

      if (inspecting) ...[
        const SizedBox(height: 12),
        const Text('Inspection', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        if ((c['inspection']?['notes'] ?? '').toString().isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${c['inspection']['notes']}')),
        const SizedBox(height: 10),
        TextField(controller: tread, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Tread left (mm)')),
        const SizedBox(height: 12),
        if (!rejecting) ...[
          FilledButton(style: FilledButton.styleFrom(backgroundColor: const Color(0xFF15803D)), onPressed: busy ? null : () => inspect('accept'), child: const Text('Accept')),
          const SizedBox(height: 10),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB45309)), onPressed: busy ? null : () => inspect('repair'), child: const Text('Accept with repair')),
          const SizedBox(height: 10),
          OutlinedButton(style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFB91C1C)), onPressed: busy ? null : () => setState(() => rejecting = true), child: const Text('Reject…')),
        ] else ...[
          TextField(controller: reason, autofocus: true, decoration: InputDecoration(labelText: 'Why is it rejected?', hintText: 'e.g. belt separation', errorText: fieldError('rejectReason')), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB91C1C)), onPressed: busy || reason.text.trim().isEmpty ? null : () => inspect('reject'), child: const Text('Reject the tyre')),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: () => setState(() => rejecting = false), child: const Text('Cancel')),
        ],
      ],

      if (onFloor) ...[
        const SizedBox(height: 12),
        Text(stageName, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        if (stage == 2) ...[
          const SizedBox(height: 10),
          GridView.count(
            crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 2.4,
            children: [
              _measure('circumference', 'Circumference (mm)'),
              _measure('width', 'Crown width (mm)'),
              _measure('radius', 'Radius (mm)'),
              _measure('texture', 'Texture (1–6)', number: false),
            ],
          ),
        ],
        const SizedBox(height: 12),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(64)),
          onPressed: busy || waiting.isNotEmpty ? null : () => done(stageName),
          child: Text(busy ? 'Saving…' : '$stageName done'),
        ),
        Padding(padding: const EdgeInsets.only(top: 6), child: Center(child: Text('Saved with your name: ${api.workerName}', style: const TextStyle(color: Colors.black54)))),
      ],

      if (status == 'Open' && stage == 7)
        _Info(c['curingBatch'] != null ? 'In the ${(c['process'] as String).toLowerCase()} chamber, batch ${c['curingBatch']}.' : 'Built. Waiting to be loaded into the ${(c['process'] as String).toLowerCase()} chamber.'),
      if (status != 'Open') _Info('This tyre is ${status.toLowerCase()}. Nothing to do here.'),

      if (status == 'Open' && stage >= 2) _Material(card: c, busy: busy, run: run),

      if (log.isNotEmpty) ...[
        const SizedBox(height: 16),
        const Text('Done so far', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        for (final l in log)
          Card(child: ListTile(title: Text('${l['stage']} · ${l['operator'] ?? '–'}'), subtitle: (l['detail'] ?? '').toString().isEmpty ? null : Text('${l['detail']}'))),
      ],
      const SizedBox(height: 24),
    ]);
  }

  Widget _measure(String k, String label, {bool number = true}) => TextField(
        controller: buff[k],
        keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.text,
        decoration: InputDecoration(labelText: label, errorText: fieldError('buffing.$k')),
      );

  TableRow _row(String k, String v, {bool bold = false, Color? color}) => TableRow(children: [
        Padding(padding: const EdgeInsets.only(right: 14, bottom: 6), child: Text(k, style: const TextStyle(color: Colors.black54, fontSize: 16))),
        Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(v, style: TextStyle(fontSize: 16, fontWeight: bold ? FontWeight.w700 : FontWeight.w400, color: color))),
      ]);
}

/// Material used on the tyre. Booking takes it out of stock; with too little stock a production order makes it and the tyre waits.
class _Material extends StatefulWidget {
  const _Material({required this.card, required this.busy, required this.run});
  final Map<String, dynamic> card;
  final bool busy;
  final Future<void> Function(Future<void> Function(), String, {bool back}) run;
  @override
  State<_Material> createState() => _MaterialState();
}

class _MaterialState extends State<_Material> {
  bool open = false;
  List<Map<String, dynamic>>? items;
  String? warehouse;
  String? item;
  final qty = TextEditingController();

  Future<void> start() async {
    setState(() => open = true);
    final api = Api.instance;
    final res = await Future.wait([api.get('/lookup/items?use=stock'), api.get('/warehouses')]);
    final whs = (res[1]['rows'] as List).cast<Map<String, dynamic>>().where((w) => w['active'] != false && (widget.card['branch'] == null || w['branch'] == widget.card['branch'])).toList();
    String? pick(RegExp r) => whs.where((w) => r.hasMatch('${w['code']}')).map((w) => '${w['code']}').firstOrNull;
    setState(() {
      items = (res[0]['rows'] as List).cast<Map<String, dynamic>>();
      warehouse = pick(RegExp('PROD', caseSensitive: false)) ?? pick(RegExp('MAIN', caseSensitive: false)) ?? (whs.isEmpty ? null : '${whs.first['code']}');
    });
  }

  @override
  Widget build(BuildContext context) {
    final used = (widget.card['materials'] as List? ?? []).cast<Map<String, dynamic>>();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 16),
      const Text('Material used', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
      if (used.isEmpty && !open) const Padding(padding: EdgeInsets.only(top: 4), child: Text('None booked yet.', style: TextStyle(color: Colors.black54))),
      for (final m in used)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text('${m['qty']} ${m['uom'] ?? ''} · ${m['description'] ?? m['itemCode']}${m['status'] == 'waiting' ? '  –  waiting, Production Order ${m['productionOrder']}' : ''}',
              style: TextStyle(fontSize: 15, color: m['status'] == 'waiting' ? const Color(0xFF92400E) : null)),
        ),
      const SizedBox(height: 8),
      if (!open) OutlinedButton(onPressed: start, child: const Text('+ Book material')),
      if (open && items == null) const Padding(padding: EdgeInsets.all(12), child: Center(child: CircularProgressIndicator())),
      if (open && items != null) ...[
        Autocomplete<Map<String, dynamic>>(
          displayStringForOption: (o) => '${o['name']} (${o['code']})',
          optionsBuilder: (v) => v.text.isEmpty ? const Iterable.empty() : items!.where((i) => '${i['code']} ${i['name']}'.toLowerCase().contains(v.text.toLowerCase())).take(30),
          onSelected: (o) => setState(() => item = '${o['code']}'),
          fieldViewBuilder: (ctx, ctrl, focus, submit) => TextField(controller: ctrl, focusNode: focus, decoration: const InputDecoration(labelText: 'Material (type to search)')),
        ),
        const SizedBox(height: 10),
        TextField(controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Quantity'), onChanged: (_) => setState(() {})),
        Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('Taken from the store that has it (production floor first)', style: const TextStyle(color: Colors.black54))),
        FilledButton(
          onPressed: widget.busy || item == null || qty.text.trim().isEmpty
              ? null
              : () => widget.run(
                    () => Api.instance.post('/retread/job-cards/${widget.card['jobNo']}/materials', {'lines': [{'itemCode': item, 'qty': qty.text}]}),
                    'Material booked. If there was no stock, a production order is making it.',
                    back: false,
                  ),
          child: const Text('Book material'),
        ),
      ],
    ]);
  }
}

class _Alert extends StatelessWidget {
  const _Alert(this.text, {this.amber = false});
  final String text;
  final bool amber;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(top: 12),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: amber ? const Color(0xFFFFFBEB) : const Color(0xFFFEF2F2),
          border: Border.all(color: amber ? const Color(0xFFF59E0B) : const Color(0xFFFECACA)),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Text(text, style: TextStyle(fontSize: 15, color: amber ? const Color(0xFF92400E) : const Color(0xFF991B1B))),
      );
}

class _Info extends StatelessWidget {
  const _Info(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(top: 12), child: Padding(padding: const EdgeInsets.all(16), child: Text(text, style: const TextStyle(fontSize: 16))));
}
