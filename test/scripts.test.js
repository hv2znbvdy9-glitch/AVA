'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync} = require('child_process');

let passed = 0;
let failed = 0;
let skipped = 0;

function test(name, fn) {
	try {
		fn();
		passed++;
		console.log(`  ✓ ${name}`);
	} catch (error) {
		failed++;
		console.error(`  ✗ ${name}`);
		console.error(`    ${error.message}`);
}
}

function hasPowerShell() {
	try {
		execFileSync('pwsh', ['-NoProfile', '-Command', '$null'], {stdio: 'ignore'});
		return true;
	} catch (error) {
		if (error && error.code === 'ENOENT') {
			return false;
		}
		throw error;
	}
}

const powerShellAvailable = hasPowerShell();

function powerShellTest(name, fn) {
	if (!powerShellAvailable) {
		skipped++;
		console.log(`  - ${name} (skipped: pwsh unavailable)`);
		return;
	}
	test(name, fn);
}

const scriptPath = path.join(__dirname, '..', 'scripts', 'AvaSocPortalV5.ps1');
const scriptContents = fs.readFileSync(scriptPath, 'utf8');
const v4ScriptPath = path.join(__dirname, '..', 'scripts', 'AvaSocPortalV4.ps1');
const v4ScriptContents = fs.readFileSync(v4ScriptPath, 'utf8');
const nextLayerScriptPath = path.join(__dirname, '..', 'scripts', 'Ava314NextLayerAll.ps1');
const nextLayerScriptContents = fs.readFileSync(nextLayerScriptPath, 'utf8');
const safeLocalScriptPath = path.join(__dirname, '..', 'scripts', 'Ava314SafeLocalNode.ps1');
const safeLocalScriptContents = fs.readFileSync(safeLocalScriptPath, 'utf8');
const wlanSensorScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_WLAN_TANGLE_SENSOR.ps1');
const wlanSensorScriptContents = fs.readFileSync(wlanSensorScriptPath, 'utf8');
const wlanPolicyPath = path.join(__dirname, '..', 'scripts', 'ava_wlan_policy.json');
const coreStackScriptPath = path.join(__dirname, '..', 'scripts', 'AvaCoreStack.ps1');
const coreStackScriptContents = fs.readFileSync(coreStackScriptPath, 'utf8');
const spywareRiskAuditScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_SPYWARE_RISK_AUDIT.ps1');
const spywareRiskAuditScriptContents = fs.readFileSync(spywareRiskAuditScriptPath, 'utf8');
const securityGuardianScriptPath = path.join(__dirname, '..', 'scripts', 'SecurityGuardian.ps1');
const securityGuardianScriptContents = fs.readFileSync(securityGuardianScriptPath, 'utf8');
const symbolicMemoryPortalScriptPath = path.join(__dirname, '..', 'scripts', 'AvaSymbolicMemoryPortal.ps1');
const symbolicMemoryPortalScriptContents = fs.readFileSync(symbolicMemoryPortalScriptPath, 'utf8');
const wandersmannMemoryCoreScriptPath = path.join(__dirname, '..', 'scripts', 'WandersmannMemoryCore.ps1');
const wandersmannMemoryCoreScriptContents = fs.readFileSync(wandersmannMemoryCoreScriptPath, 'utf8');
const safeAuditScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_SAFE_AUDIT_CHAT_MODE_v1.ps1');
const safeAuditScriptContents = fs.readFileSync(safeAuditScriptPath, 'utf8');
const safeAuditStarterPath = path.join(__dirname, '..', 'scripts', 'START_AVA_SAFE_AUDIT_ADMIN.cmd');
const safeAuditStarterContents = fs.readFileSync(safeAuditStarterPath, 'utf8');
const devito01610ScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_DEVITO_01610_SAFE_AUDIT.ps1');
const devito01610ScriptContents = fs.readFileSync(devito01610ScriptPath, 'utf8');
const satelliteLabScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_01610_SATELLITE_LAB.ps1');
const satelliteLabScriptContents = fs.readFileSync(satelliteLabScriptPath, 'utf8');
const smb445FirewallScriptPath = path.join(__dirname, '..', 'scripts', 'AVA_01610_SMB445_FIREWALL.ps1');
const smb445FirewallScriptContents = fs.readFileSync(smb445FirewallScriptPath, 'utf8');

console.log('script tests\n');

test('AVA SOC Portal V5 script should exist', () => {
	assert.ok(fs.existsSync(scriptPath));
});

powerShellTest('AVA SOC Portal V5 script should parse without PowerShell syntax errors', () => {
	const escapedPath = scriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SOC Portal V5 script should not contain pasted template artifacts', () => {
	assert.ok(!scriptContents.includes('<__filter_complete__>'));
	assert.ok(!scriptContents.includes('</tbody></table></div>'));
	assert.ok(!scriptContents.includes('2&gt;&amp;1'));
});

test('AVA SOC Portal V5 script should render structured alert and firewall tables', () => {
	assert.ok(scriptContents.includes('<h2>Alerts</h2>'));
	assert.ok(scriptContents.includes('<thead><tr><th>Severity</th><th>Title</th><th>Message</th><th>Score</th><th>Time</th></tr></thead>'));
	assert.ok(scriptContents.includes('<h2>Firewall Profiles</h2>'));
});

test('AVA SOC Portal V5 hardening should use localized-safe admin identity and a Tangle mutex', () => {
	assert.ok(scriptContents.includes("Get-LocalGroupMember -SID 'S-1-5-32-544'"));
	assert.ok(scriptContents.includes("Global\\AVA_SOC_PORTAL_V5_TANGLE"));
	assert.ok(scriptContents.includes('AbandonedMutexException'));
});


test('AVA 3.14 NEXT LAYER script should exist', () => {
	assert.ok(fs.existsSync(nextLayerScriptPath));
});

powerShellTest('AVA 3.14 NEXT LAYER script should parse without PowerShell syntax errors', () => {
	const escapedPath = nextLayerScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA 3.14 NEXT LAYER script should not contain pasted template artifacts', () => {
	assert.ok(!nextLayerScriptContents.includes('<__filter_complete__>'));
	assert.ok(!nextLayerScriptContents.includes('2&gt;&amp;1'));
});

test('AVA 3.14 SAFE LOCAL NODE script should exist', () => {
	assert.ok(fs.existsSync(safeLocalScriptPath));
});

powerShellTest('AVA 3.14 SAFE LOCAL NODE script should parse without PowerShell syntax errors', () => {
	const escapedPath = safeLocalScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA 3.14 SAFE LOCAL NODE script should not contain pasted template artifacts', () => {
	assert.ok(!safeLocalScriptContents.includes('<__filter_complete__>'));
	assert.ok(!safeLocalScriptContents.includes('2&gt;&amp;1'));
});

test('AVA WLAN TANGLE SENSOR script should exist', () => {
	assert.ok(fs.existsSync(wlanSensorScriptPath));
});

powerShellTest('AVA WLAN TANGLE SENSOR script should parse without PowerShell syntax errors', () => {
	const escapedPath = wlanSensorScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA WLAN TANGLE SENSOR script should define defensive WLAN collection outputs', () => {
	assert.ok(wlanSensorScriptContents.includes("netsh wlan show networks mode=bssid"));
	assert.ok(wlanSensorScriptContents.includes("arp -a"));
	assert.ok(wlanSensorScriptContents.includes("Get-NetNeighbor -AddressFamily IPv4"));
	assert.ok(wlanSensorScriptContents.includes("ava_wlan_guardian_v1.html"));
	assert.ok(wlanSensorScriptContents.includes("AVA_WLAN_GUARDIAN_V1_1"));
	assert.ok(wlanSensorScriptContents.includes("[ValidateRange(10, 86400)]"));
	assert.ok(wlanSensorScriptContents.includes("ava_wlan_admin_policy.json"));
	assert.ok(wlanSensorScriptContents.includes("'LOCAL_DEFENSIVE_READ_ONLY'"));
	assert.ok(wlanSensorScriptContents.includes("'monitor_mode'"));
	assert.ok(wlanSensorScriptContents.includes("'deauthentication'"));
	assert.ok(wlanSensorScriptContents.includes("'credential_cracking'"));
	assert.ok(wlanSensorScriptContents.includes("Authentifizierung"));
	assert.ok(wlanSensorScriptContents.includes("Verschlüsselung"));
	assert.ok(wlanSensorScriptContents.includes("Funktyp"));
	assert.ok(wlanSensorScriptContents.includes("Kanal"));
});

test('AVA WLAN sensor should include a documented local JSON policy', () => {
	assert.ok(fs.existsSync(wlanPolicyPath));
	const policy = JSON.parse(fs.readFileSync(wlanPolicyPath, 'utf8'));
	assert.strictEqual(policy.mode, 'LOCAL_DEFENSIVE_READ_ONLY');
	assert.strictEqual(policy.scope, 'local');
	assert.strictEqual(policy.monitoring.interval_seconds.minimum, 10);
	assert.strictEqual(policy.monitoring.interval_seconds.maximum, 86400);
	assert.strictEqual(policy.monitoring.interval_seconds.default, 60);
	assert.ok(policy.allowed_operations.includes('visible_wifi_inventory'));
	assert.ok(policy.allowed_operations.includes('local_jsonl_logging'));
	assert.ok(policy.allowed_operations.includes('local_html_report'));
	assert.ok(policy.excluded_operations.includes('monitor_mode'));
	assert.ok(policy.excluded_operations.includes('deauthentication'));
	assert.ok(policy.excluded_operations.includes('credential_cracking'));
	assert.ok(policy.excluded_operations.includes('remote_system_access'));
	assert.deepStrictEqual(policy.german_wlan_labels.authentication, ['Authentication', 'Authentifizierung']);
	assert.deepStrictEqual(policy.german_wlan_labels.encryption, ['Encryption', 'Verschlüsselung']);
	assert.deepStrictEqual(policy.german_wlan_labels.radio_type, ['Radio type', 'Funktyp']);
	assert.deepStrictEqual(policy.german_wlan_labels.channel, ['Channel', 'Kanal']);
});

test('AVA CORE STACK script should exist', () => {
	assert.ok(fs.existsSync(coreStackScriptPath));
});

powerShellTest('AVA CORE STACK script should parse without PowerShell syntax errors', () => {
	const escapedPath = coreStackScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA CORE STACK script should not contain pasted template artifacts', () => {
	assert.ok(!coreStackScriptContents.includes('<__filter_complete__>'));
	assert.ok(!coreStackScriptContents.includes('2&gt;&amp;1'));
});

test('AVA CORE STACK script should define core defensive functions', () => {
	assert.ok(coreStackScriptContents.includes('function Get-DefenderInfo'));
	assert.ok(coreStackScriptContents.includes('function Write-TangleEvent'));
	assert.ok(coreStackScriptContents.includes('function New-Snapshot'));
	assert.ok(coreStackScriptContents.includes('function Compare-WithBaseline'));
	assert.ok(coreStackScriptContents.includes('function Build-Portal'));
	assert.ok(coreStackScriptContents.includes('function Get-ProcessGraph'));
	assert.ok(coreStackScriptContents.includes('function Get-RemoteIpReputation'));
	assert.ok(coreStackScriptContents.includes('function Get-RiskAssessment'));
	assert.ok(coreStackScriptContents.includes('function Update-TrendState'));
	assert.ok(coreStackScriptContents.includes('function Get-AvaFileIntegrity'));
	assert.ok(coreStackScriptContents.includes('ava_core_portal.html'));
	assert.ok(coreStackScriptContents.includes('Portal-Dashboard mit Zeitachse'));
	assert.ok(coreStackScriptContents.includes('Trendanalyse über mehrere Tage'));
	assert.ok(coreStackScriptContents.includes('AVA Memory ↔ Alert ↔ Prozess ↔ Netzwerk'));
	assert.ok(coreStackScriptContents.includes('Integritätsprüfung der AVA-Dateien selbst'));
});

powerShellTest('AVA CORE STACK functions should be top-level and execute cleanly under StrictMode', () => {
	const escapedPath = coreStackScriptPath.replace(/'/g, "''");
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-core-stack-test-'));
	const escapedTmp = tmpDir.replace(/'/g, "''");
	try {
		const psCommand = [
			'Set-StrictMode -Version Latest',
			'$ErrorActionPreference = "Stop"',
			`$tokens = $null; $errors = $null`,
			`$ast = [System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors)`,
			'if ($errors.Count -gt 0) { throw "Parse errors" }',
			'$topFuncs = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Parent -is [System.Management.Automation.Language.NamedBlockAst] -and $n.Parent.Parent -is [System.Management.Automation.Language.ScriptBlockAst] -and $null -eq $n.Parent.Parent.Parent }, $true)',
			'$names = @($topFuncs | ForEach-Object { $_.Name })',
			'foreach ($req in @("Get-ProcessGraph","Get-AvaFileIntegrity","Add-TimelineEntry","Get-RiskAssessment","Update-TrendState","Get-TrendByDay","Update-AvaMemory","Build-Portal")) { if ($names -notcontains $req) { throw "Missing top-level function: $req" } }',
			'foreach ($fn in $topFuncs) { Invoke-Expression $fn.Extent.Text }',
			`$MemoryFile = '${escapedTmp}/ava_memory.json'`,
			`$TrendFile = '${escapedTmp}/trend_core.json'`,
			`$PortalFile = '${escapedTmp}/ava_core_portal.html'`,
			'if ((Get-RemoteIpReputation "127.0.0.1") -ne "LOOPBACK") { throw "Expected LOOPBACK" }',
			'if ((Get-RemoteIpReputation "192.168.1.10") -ne "PRIVATE") { throw "Expected PRIVATE" }',
			'if ((Get-RemoteIpReputation "8.8.8.8") -ne "PUBLIC_UNKNOWN") { throw "Expected PUBLIC_UNKNOWN" }',
			'$snap = [ordered]@{ time = "2026-11-20T12:00:00"; computer = "TEST"; user = "tester"; powershell = @([ordered]@{ pid = 100; ppid = 50; name = "pwsh.exe"; suspicious = $false; hits = @() }); network = [ordered]@{ tcp = @([ordered]@{ process = "pwsh"; pid = 100; local_port = 50000; remote_address = "8.8.8.8"; remote_port = 443; remote_reputation = "PUBLIC_UNKNOWN" }); udp = @() } }',
			'$graph = Get-ProcessGraph -Snapshot $snap',
			'if ($graph.edges.Count -lt 2) { throw "Expected parent_child and process_network edges" }',
			'$alerts = New-Object System.Collections.Generic.List[object]',
			'$alerts.Add([ordered]@{ severity = "MEDIUM"; type = "NETWORK_RISK_PORT"; message = "Test"; data = [ordered]@{ pid = 100; process = "pwsh"; remote_address = "8.8.8.8" } })',
			'$integrity = [ordered]@{ status = "OK"; added = @(); changed = @(); missing = @() }',
			'$risk = Get-RiskAssessment -Alerts $alerts -Snapshot $snap -Integrity $integrity',
			'if ($risk.score -ne 15 -or $risk.level -ne "LOW") { throw "Unexpected risk score/level" }',
			'$mem1 = @(Update-AvaMemory -Alerts $alerts)',
			'$mem2 = @(Update-AvaMemory -Alerts $alerts)',
			'if ($mem1.Count -ne 1 -or $mem2.Count -ne 1) { throw "Expected deduplicated memory entry" }',
			'$trendEntries = Update-TrendState -Snapshot $snap -Alerts $alerts -Risk $risk',
			'$trend = @(Get-TrendByDay -TrendEntries $trendEntries)',
			'if ($trend.Count -lt 1) { throw "Expected daily trend summary" }',
			'$tl = @(Add-TimelineEntry -Category "SYSTEM" -Severity "INFO" -Title "Test" -Detail "OK")',
			'Build-Portal -Snapshot $snap -Alerts $alerts -Risk $risk -Timeline $tl -Trend $trend -ProcessGraph $graph -Integrity $integrity -Memory $mem2',
			'if (-not (Test-Path $PortalFile)) { throw "Portal file not created" }',
		].join('; ');
		execFileSync('pwsh', ['-NoProfile', '-Command', psCommand], {stdio: 'pipe'});
	} finally {
		fs.rmSync(tmpDir, {recursive: true, force: true});
	}
});

// ---------------------------------------------------------------------------
// AVA SOC Portal V6 — Safe Graph Engine
// ---------------------------------------------------------------------------

const v6ScriptPath = path.join(__dirname, '..', 'scripts', 'AvaSocPortalV6.ps1');
const v6ScriptContents = fs.readFileSync(v6ScriptPath, 'utf8');

test('AVA SOC Portal V6 script should exist', () => {
	assert.ok(fs.existsSync(v6ScriptPath));
});

powerShellTest('AVA SOC Portal V6 script should parse without PowerShell syntax errors', () => {
	const escapedPath = v6ScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SOC Portal V6 script should not contain pasted template artifacts', () => {
	assert.ok(!v6ScriptContents.includes('<__filter_complete__>'));
	assert.ok(!v6ScriptContents.includes('2&gt;&amp;1'));
});

test('AVA SOC Portal V6 script should define Timeline Engine and Heatmap features', () => {
	assert.ok(v6ScriptContents.includes('function New-TimelineEvent'));
	assert.ok(v6ScriptContents.includes('function Build-HeatmapHtml'));
	assert.ok(v6ScriptContents.includes('function Build-TimelineHtml'));
	assert.ok(v6ScriptContents.includes('ava_soc_portal_v6.html'));
	assert.ok(v6ScriptContents.includes('AVA SOC PORTAL V6'));
});

// ---------------------------------------------------------------------------
// AVA SOC Portal V7 — Safe Memory Layer
// ---------------------------------------------------------------------------

const v7ScriptPath = path.join(__dirname, '..', 'scripts', 'AvaSocPortalV7.ps1');
const v7ScriptContents = fs.readFileSync(v7ScriptPath, 'utf8');

test('AVA SOC Portal V7 script should exist', () => {
	assert.ok(fs.existsSync(v7ScriptPath));
});

powerShellTest('AVA SOC Portal V7 script should parse without PowerShell syntax errors', () => {
	const escapedPath = v7ScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SOC Portal V7 script should not contain pasted template artifacts', () => {
	assert.ok(!v7ScriptContents.includes('<__filter_complete__>'));
	assert.ok(!v7ScriptContents.includes('2&gt;&amp;1'));
});

test('AVA SOC Portal V7 script should define Memory Layer and Correlation Engine features', () => {
	assert.ok(v7ScriptContents.includes('function Get-AutoTags'));
	assert.ok(v7ScriptContents.includes('function Get-CorrelationGroups'));
	assert.ok(v7ScriptContents.includes('function Add-MemoryEntry'));
	assert.ok(v7ScriptContents.includes('function Load-Memory'));
	assert.ok(v7ScriptContents.includes('function Save-Memory'));
	assert.ok(v7ScriptContents.includes('ava_soc_portal_v7.html'));
	assert.ok(v7ScriptContents.includes('AVA SOC PORTAL V7'));
});

// ---------------------------------------------------------------------------
// AVA Baseline Drift Detection
// ---------------------------------------------------------------------------

const driftScriptPath = path.join(__dirname, '..', 'scripts', 'AvaBaselineDrift.ps1');
const driftScriptContents = fs.readFileSync(driftScriptPath, 'utf8');

test('AVA Baseline Drift script should exist', () => {
	assert.ok(fs.existsSync(driftScriptPath));
});

powerShellTest('AVA Baseline Drift script should parse without PowerShell syntax errors', () => {
	const escapedPath = driftScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA Baseline Drift script should not contain pasted template artifacts', () => {
	assert.ok(!driftScriptContents.includes('<__filter_complete__>'));
	assert.ok(!driftScriptContents.includes('2&gt;&amp;1'));
});

test('AVA Baseline Drift script should define core drift detection functions', () => {
	assert.ok(driftScriptContents.includes('function New-BaselineSnapshot'));
	assert.ok(driftScriptContents.includes('function Save-Baseline'));
	assert.ok(driftScriptContents.includes('function Load-Baseline'));
	assert.ok(driftScriptContents.includes('function Compare-Snapshots'));
	assert.ok(driftScriptContents.includes('function New-DriftReport'));
	assert.ok(driftScriptContents.includes('ava_baseline_drift.html'));
	assert.ok(driftScriptContents.includes('AVA BASELINE DRIFT'));
});

// ---------------------------------------------------------------------------
// AVA SPYWARE RISK AUDIT
// ---------------------------------------------------------------------------

test('AVA SPYWARE RISK AUDIT script should exist', () => {
	assert.ok(fs.existsSync(spywareRiskAuditScriptPath));
});

powerShellTest('AVA SPYWARE RISK AUDIT script should parse without PowerShell syntax errors', () => {
	const escapedPath = spywareRiskAuditScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SPYWARE RISK AUDIT script should not contain pasted template artifacts', () => {
	assert.ok(!spywareRiskAuditScriptContents.includes('<__filter_complete__>'));
	assert.ok(!spywareRiskAuditScriptContents.includes('2&gt;&amp;1'));
});

test('AVA SPYWARE RISK AUDIT script should define read-only audit/tangle/report outputs', () => {
	assert.ok(spywareRiskAuditScriptContents.includes('AVA SPYWARE RISK AUDIT'));
	assert.ok(spywareRiskAuditScriptContents.includes("Read-Only / Lokal / Keine Änderungen"));
	assert.ok(spywareRiskAuditScriptContents.includes("Write-Tangle -Type 'AVA_SPYWARE_RISK_AUDIT'"));
	assert.ok(spywareRiskAuditScriptContents.includes('ava_spyware_risk_audit.html'));
	assert.ok(spywareRiskAuditScriptContents.includes('ava_spyware_risk_audit.json'));
	assert.ok(spywareRiskAuditScriptContents.includes('ava_spyware_risk_audit.txt'));
	assert.ok(spywareRiskAuditScriptContents.includes('Get-MpComputerStatus'));
	assert.ok(spywareRiskAuditScriptContents.includes('Get-NetTCPConnection -State Established'));
});

// ---------------------------------------------------------------------------
// AVA AUTO START + 5 MIN REPEAT
// ---------------------------------------------------------------------------

const autoStartScriptPath = path.join(__dirname, '..', 'scripts', 'AvaAutoStart.ps1');
const autoStartScriptContents = fs.readFileSync(autoStartScriptPath, 'utf8');

test('AVA Auto Start script should exist', () => {
	assert.ok(fs.existsSync(autoStartScriptPath));
});

powerShellTest('AVA Auto Start script should parse without PowerShell syntax errors', () => {
	const escapedPath = autoStartScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA Auto Start script should not contain pasted template artifacts', () => {
	assert.ok(!autoStartScriptContents.includes('<__filter_complete__>'));
	assert.ok(!autoStartScriptContents.includes('2&gt;&amp;1'));
});

test('AVA Auto Start script should define scheduled task with correct settings', () => {
	assert.ok(autoStartScriptContents.includes('AVA_SOC_V7_SAFE'));
	assert.ok(autoStartScriptContents.includes('Register-ScheduledTask'));
	assert.ok(autoStartScriptContents.includes('PT5M'));
	assert.ok(autoStartScriptContents.includes('P36500D'));
	assert.ok(autoStartScriptContents.includes('RunLevel Highest'));
	assert.ok(autoStartScriptContents.includes('New-ScheduledTaskAction'));
	assert.ok(autoStartScriptContents.includes('New-ScheduledTaskTrigger'));
	assert.ok(autoStartScriptContents.includes('New-ScheduledTaskSettingsSet'));
});

// ---------------------------------------------------------------------------
// SecurityGuardian + Memory scripts — local defensive/private scope checks
// ---------------------------------------------------------------------------

test('SecurityGuardian script should exist', () => {
	assert.ok(fs.existsSync(securityGuardianScriptPath));
});

powerShellTest('SecurityGuardian script should parse without PowerShell syntax errors', () => {
	const escapedPath = securityGuardianScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('SecurityGuardian script should declare local defensive non-offensive intent', () => {
	assert.ok(securityGuardianScriptContents.includes('Lokal / Defensiv / Administrative Hardening'));
	assert.ok(securityGuardianScriptContents.includes('Keine Angriffe'));
	assert.ok(securityGuardianScriptContents.includes('Keine Exploits'));
	assert.ok(securityGuardianScriptContents.includes('Keine Fremdscans'));
});

test('AVA Symbolic Memory Portal script should exist', () => {
	assert.ok(fs.existsSync(symbolicMemoryPortalScriptPath));
});

powerShellTest('AVA Symbolic Memory Portal script should parse without PowerShell syntax errors', () => {
	const escapedPath = symbolicMemoryPortalScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA Symbolic Memory Portal script should declare local private read-only scope', () => {
	assert.ok(symbolicMemoryPortalScriptContents.includes('Lokal / Privat / Read-Only / Kein Upload / Keine Überwachung'));
});

test('Wandersmann Memory Core script should exist', () => {
	assert.ok(fs.existsSync(wandersmannMemoryCoreScriptPath));
});

powerShellTest('Wandersmann Memory Core script should parse without PowerShell syntax errors', () => {
	const escapedPath = wandersmannMemoryCoreScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('Wandersmann Memory Core script should declare local private no-upload scope', () => {
	assert.ok(wandersmannMemoryCoreScriptContents.includes('Lokal / Privat / Erinnerungsportal'));
	assert.ok(wandersmannMemoryCoreScriptContents.includes('Keine Cloud. Kein Upload. Keine Überwachung.'));
});

// ---------------------------------------------------------------------------
// AVA SOC Portal V6 — Safe Edition (snapshot + analysis JSON output)
// ---------------------------------------------------------------------------

const v6SafeScriptPath = path.join(__dirname, '..', 'scripts', 'AvaSocPortalV6Safe.ps1');
const v6SafeScriptContents = fs.readFileSync(v6SafeScriptPath, 'utf8');

test('AVA SOC Portal V6 Safe script should exist', () => {
	assert.ok(fs.existsSync(v6SafeScriptPath));
});

powerShellTest('AVA SOC Portal V6 Safe script should parse without PowerShell syntax errors', () => {
	const escapedPath = v6SafeScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SOC Portal V6 Safe script should not contain pasted template artifacts', () => {
	assert.ok(!v6SafeScriptContents.includes('<__filter_complete__>'));
	assert.ok(!v6SafeScriptContents.includes('2&gt;&amp;1'));
});

test('AVA SOC Portal V6 Safe script should define portal, snapshot and analysis JSON outputs', () => {
	assert.ok(v6SafeScriptContents.includes('AVA SOC PORTAL V6 SAFE'));
	assert.ok(v6SafeScriptContents.includes('ava_soc_portal_v6_safe.html'));
	assert.ok(v6SafeScriptContents.includes('snapshot_latest.json'));
	assert.ok(v6SafeScriptContents.includes('analysis_latest.json'));
	assert.ok(v6SafeScriptContents.includes('function Build-Portal'));
	assert.ok(v6SafeScriptContents.includes('function New-Snapshot'));
	assert.ok(v6SafeScriptContents.includes('function Analyze-Snapshot'));
	assert.ok(v6SafeScriptContents.includes('function Write-Tangle'));
});

// ---------------------------------------------------------------------------
// AVA SAFE AUDIT CHAT MODE v1
// ---------------------------------------------------------------------------

test('AVA SAFE AUDIT CHAT MODE v1 script should exist', () => {
	assert.ok(fs.existsSync(safeAuditScriptPath));
});

powerShellTest('AVA SAFE AUDIT CHAT MODE v1 script should parse without PowerShell syntax errors', () => {
	const escapedPath = safeAuditScriptPath.replace(/'/g, "''");
	const parseCommand = [
		"$tokens = $null",
		"$errors = $null",
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		"if ($errors.Count -gt 0) {",
		"\t$errors | ForEach-Object { $_.Message }",
		"\texit 1",
		"}",
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SAFE AUDIT CHAT MODE v1 script should define read-only audit outputs', () => {
	assert.ok(safeAuditScriptContents.includes('SAFE_AUDIT_CHAT_MODE_v1'));
	assert.ok(safeAuditScriptContents.includes('Read-only audit. No firewall, Defender, Registry, user, service, or scheduled-task changes.'));
	assert.ok(safeAuditScriptContents.includes('Run-Safe'));
	assert.ok(safeAuditScriptContents.includes('20_findings'));
	assert.ok(safeAuditScriptContents.includes('AVA_SAFE_AUDIT_REPORT.html'));
	assert.ok(safeAuditScriptContents.includes('Compress-Archive'));
});

test('AVA SAFE AUDIT admin starter should exist and call the script', () => {
	assert.ok(fs.existsSync(safeAuditStarterPath));
	assert.ok(safeAuditStarterContents.includes('AVA_SAFE_AUDIT_CHAT_MODE_v1.ps1'));
	assert.ok(safeAuditStarterContents.includes('-ExecutionPolicy Bypass'));
	assert.ok(safeAuditStarterContents.includes('-OpenReport'));
});

// ---------------------------------------------------------------------------
// AVA DEVITO 01610 SAFE AUDIT
// ---------------------------------------------------------------------------

test('AVA DEVITO 01610 SAFE AUDIT script should exist', () => {
	assert.ok(fs.existsSync(devito01610ScriptPath));
});

powerShellTest('AVA DEVITO 01610 SAFE AUDIT script should parse without PowerShell syntax errors', () => {
	const escapedPath = devito01610ScriptPath.replace(/'/g, "''");
	const parseCommand = [
		'$tokens = $null',
		'$errors = $null',
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		'if ($errors.Count -gt 0) {',
		'\t$errors | ForEach-Object { $_.Message }',
		'\texit 1',
		'}',
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA DEVITO 01610 SAFE AUDIT script should define read-only audit outputs', () => {
	assert.ok(devito01610ScriptContents.includes('SAFE_AUDIT_DIRECT_PASTE_v1'));
	assert.ok(devito01610ScriptContents.includes('Read-only audit. No firewall, Defender, Registry, user, service, or scheduled-task changes.'));
	assert.ok(devito01610ScriptContents.includes('Run-Safe'));
	assert.ok(devito01610ScriptContents.includes('18_findings'));
	assert.ok(devito01610ScriptContents.includes('AVA_SAFE_AUDIT_REPORT.html'));
	assert.ok(devito01610ScriptContents.includes('Compress-Archive'));
});

test('AVA DEVITO 01610 SAFE AUDIT script should not contain broken placeholders', () => {
	assert.ok(!devito01610ScriptContents.includes('$dhild'));
	assert.ok(!devito01610ScriptContents.includes('$env:dhild'));
	assert.ok(!devito01610ScriptContents.includes('$env:ava\\'));
	assert.ok(!devito01610ScriptContents.includes('&amp;'));
	assert.ok(!devito01610ScriptContents.includes('Danny Devito'));
	assert.ok(!devito01610ScriptContents.includes('Danny Nico Hildebrand'));
	assert.ok(!devito01610ScriptContents.includes('foreach ($AVA in $AVA)'));
	assert.ok(!devito01610ScriptContents.includes('"AVA 01610"'));
});

test('AVA SOC Portal V4 script should exist', () => {
	assert.ok(fs.existsSync(v4ScriptPath));
});

powerShellTest('AVA SOC Portal V4 script should parse without PowerShell syntax errors', () => {
	const escapedPath = v4ScriptPath.replace(/'/g, "''");
	const parseCommand = [
		'$tokens = $null',
		'$errors = $null',
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		'if ($errors.Count -gt 0) {',
		'\t$errors | ForEach-Object { $_.Message }',
		'\texit 1',
		'}',
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA SOC Portal V4 script should define Graph Engine features', () => {
	assert.ok(v4ScriptContents.includes('function Ensure-Dirs'));
	assert.ok(v4ScriptContents.includes('function Html'));
	assert.ok(v4ScriptContents.includes('function Read-JsonLines'));
	assert.ok(v4ScriptContents.includes('function Add-Node'));
	assert.ok(v4ScriptContents.includes('function Add-Link'));
	assert.ok(v4ScriptContents.includes('function Build-Graph'));
	assert.ok(v4ScriptContents.includes('function Get-Risk'));
	assert.ok(v4ScriptContents.includes('function Build-Portal'));
	assert.ok(v4ScriptContents.includes('graph_v4.json'));
	assert.ok(v4ScriptContents.includes('ava_portal_v4.html'));
});

// ---------------------------------------------------------------------------
// AVA 01610 SATELLITE LAB — local defensive simulation
// ---------------------------------------------------------------------------

powerShellTest('AVA 01610 SATELLITE LAB script should parse without PowerShell syntax errors', () => {
	const escapedPath = satelliteLabScriptPath.replace(/'/g, "''");
	const parseCommand = [
		'$tokens = $null',
		'$errors = $null',
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		'if ($errors.Count -gt 0) {',
		'\t$errors | ForEach-Object { $_.Message }',
		'\texit 1',
		'}',
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA 01610 SATELLITE LAB should use ephemeral keys and explicit nested key lookup', () => {
	assert.ok(satelliteLabScriptContents.includes('RandomNumberGenerator'));
	assert.ok(satelliteLabScriptContents.includes('HMACSHA256'));
	assert.ok(satelliteLabScriptContents.includes('Test-ByteArrayEquality'));
	assert.ok(satelliteLabScriptContents.includes("$Bodenstation['Keys']['Satellit A']"));
	assert.ok(!satelliteLabScriptContents.includes('$Bodenstation.Keys['));
	assert.ok(!satelliteLabScriptContents.includes('SecretKey_SatA_01610_Ava_Safe'));
	assert.ok(!/[^\x00-\x7F]/.test(satelliteLabScriptContents));
});

test('AVA 01610 SATELLITE LAB should stay local and avoid privileged system changes', () => {
	const forbidden = [
		'Invoke-WebRequest', 'Invoke-RestMethod', 'Register-ScheduledTask',
		'New-NetFirewallRule', 'Set-ItemProperty', 'Set-Service', 'Start-Process',
	];
	for (const command of forbidden) {
		assert.ok(!satelliteLabScriptContents.includes(command), `${command} must not be present`);
	}
});

powerShellTest('AVA 01610 SATELLITE LAB should run and reject forged and replayed commands', () => {
	const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ava-01610-lab-'));
	try {
		execFileSync('pwsh', [
			'-NoProfile',
			'-File', satelliteLabScriptPath,
			'-OutputDirectory', outputRoot,
		], {stdio: 'pipe'});
		const reportPath = path.join(outputRoot, 'Reports', 'ava_satellite_lab_log.json');
		const events = JSON.parse(fs.readFileSync(reportPath, 'utf8').replace(/^\uFEFF/, ''));
		const types = events.map(event => event.Type);
		assert.ok(types.includes('AUTH_SUCCESS'));
		assert.ok(types.includes('AUTH_FAILURE'));
		assert.ok(types.includes('REPLAY_REJECTED'));
		assert.ok(types.includes('SIM_COMPLETE'));
		assert.ok(!fs.readFileSync(reportPath, 'utf8').includes('SecretKey_'));
	} finally {
		fs.rmSync(outputRoot, {recursive: true, force: true});
	}
});

test('AVA 01610 SMB 445 firewall helper should exist and default to read-only audit', () => {
	assert.ok(fs.existsSync(smb445FirewallScriptPath));
	assert.ok(smb445FirewallScriptContents.includes("[string]$Mode = 'Audit'"));
	assert.ok(smb445FirewallScriptContents.includes('ChangesMade = $false'));
});

powerShellTest('AVA 01610 SMB 445 firewall helper should parse without PowerShell syntax errors', () => {
	const escapedPath = smb445FirewallScriptPath.replace(/'/g, "''");
	const parseCommand = [
		'$tokens = $null',
		'$errors = $null',
		`[System.Management.Automation.Language.Parser]::ParseFile('${escapedPath}', [ref]$tokens, [ref]$errors) | Out-Null`,
		'if ($errors.Count -gt 0) {',
		'\t$errors | ForEach-Object { $_.Message }',
		'\texit 1',
		'}',
	].join('; ');

	execFileSync('pwsh', ['-NoProfile', '-Command', parseCommand], {stdio: 'pipe'});
});

test('AVA 01610 SMB 445 firewall helper should scope changes and rollback to its exact inbound TCP 445 rule', () => {
	assert.ok(smb445FirewallScriptContents.includes('SupportsShouldProcess = $true'));
	assert.ok(smb445FirewallScriptContents.includes("-Direction Inbound -Action Block -Protocol TCP -LocalPort 445"));
	assert.ok(smb445FirewallScriptContents.includes('if (-not $rule.Enabled)'));
	assert.ok(smb445FirewallScriptContents.includes("Disable-NetFirewallRule -Name $ruleName"));
	assert.ok(!smb445FirewallScriptContents.includes('Remove-NetFirewallRule'));
	assert.ok(!smb445FirewallScriptContents.includes('Invoke-WebRequest'));
	assert.ok(!smb445FirewallScriptContents.includes('Invoke-RestMethod'));
});

console.log(`\n${passed} passing, ${failed} failing, ${skipped} skipped`);
process.exit(failed > 0 ? 1 : 0);
