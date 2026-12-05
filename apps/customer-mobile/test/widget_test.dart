import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ruchi_customer_mobile/main.dart';

void main() {
  testWidgets('Renders customer mobile login screen with demo prefill', (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: RuchiMobileApp()));
    expect(find.text('Ruchi Foodline Pantry'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
  });
}
