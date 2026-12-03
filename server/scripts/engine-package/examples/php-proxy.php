<?php
// OPTION C (PHP / WordPress hosting): save as briefready.php on your site.
// Browser code posts JSON to /briefready.php?action=analyse (or compare-scope).
// Put the two values below in your server config or a file outside the web root.
$engineUrl = getenv('BRIEFREADY_ENGINE_URL') ?: 'https://YOUR-ENGINE-ADDRESS';
$engineKey = getenv('BRIEFREADY_ENGINE_KEY') ?: '';

$action = $_GET['action'] ?? '';
if (!in_array($action, ['analyse', 'compare-scope'], true) || $_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(404); header('Content-Type: application/json');
  echo '{"error":{"code":"NOT_FOUND","message":"Unknown action."}}'; exit;
}
$ch = curl_init("$engineUrl/$action");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_POSTFIELDS => file_get_contents('php://input'),
  CURLOPT_HTTPHEADER => ['Content-Type: application/json', "x-api-key: $engineKey"],
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_TIMEOUT => 120,
]);
$body = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE) ?: 504;
curl_close($ch);
http_response_code($body === false ? 504 : $status);
header('Content-Type: application/json');
echo $body === false ? '{"error":{"code":"ENGINE_UNREACHABLE","message":"The analysis service did not respond.","retryable":true}}' : $body;
