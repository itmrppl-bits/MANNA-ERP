import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:manna_floor/api.dart';
import 'package:manna_floor/main.dart';

void main() {
  testWidgets('first start asks for the server and sign-in', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await Api.instance.load();
    await tester.pumpWidget(const MannaFloor());
    expect(find.text('Server address'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
  });
}
