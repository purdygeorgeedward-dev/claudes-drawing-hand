<?php
// Claude's Drawing Hand: test connector (remote MCP server with an in-chat view).
// Stateless: holds no keys or user data and writes nothing to disk.
declare(strict_types=1);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version');
header('Access-Control-Allow-Methods: POST, OPTIONS');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') { http_response_code(204); exit; }
if ($method !== 'POST') { http_response_code(405); header('Allow: POST, OPTIONS'); exit; }

$req = json_decode((string) file_get_contents('php://input', false, null, 0, 100000), true);
if (!is_array($req) || !isset($req['method'])) { http_response_code(400); exit; }
if (!array_key_exists('id', $req)) { http_response_code(202); exit; }   // notification

const UI = 'ui://drawing-hand/view';
const MIME = 'text/html;profile=mcp-app';
$params = $req['params'] ?? [];
// The address typed into Claude; the view's sandbox name is derived from it.
$self = 'https://' . ($_SERVER['HTTP_HOST'] ?? '') . ($_SERVER['SCRIPT_NAME'] ?? '');

function reply($id, array $body): void {
    header('Content-Type: application/json');
    echo json_encode(['jsonrpc' => '2.0', 'id' => $id] + $body, JSON_UNESCAPED_SLASHES);
    exit;
}

switch ($req['method']) {
    case 'initialize':
        reply($req['id'], ['result' => [
            'protocolVersion' => $params['protocolVersion'] ?? '2025-06-18',
            'capabilities' => ['tools' => new stdClass(), 'resources' => new stdClass()],
            'serverInfo' => ['name' => 'drawing-hand-test', 'version' => '0.1.0'],
        ]]);
    case 'ping':
        reply($req['id'], ['result' => new stdClass()]);
    case 'tools/list':
        reply($req['id'], ['result' => ['tools' => [[
            'name' => 'draw_picture',
            'title' => 'Draw a picture',
            'description' => 'Draw a picture and show it in the chat. Write the prompt as plain descriptive sentences.',
            'inputSchema' => ['type' => 'object', 'required' => ['prompt'], 'properties' => [
                'prompt' => ['type' => 'string'],
                'resolution' => ['type' => 'string', 'enum' => ['512x512', '512x768', '768x512']],
            ]],
            'annotations' => ['readOnlyHint' => true],
            '_meta' => ['ui' => ['resourceUri' => UI], 'ui/resourceUri' => UI],
        ]]]]);
    case 'tools/call':
        if (($params['name'] ?? '') !== 'draw_picture') reply($req['id'], ['error' => ['code' => -32602, 'message' => 'Unknown tool']]);
        reply($req['id'], ['result' => ['content' => [['type' => 'text', 'text' => 'The picture panel is open in the chat.']]]]);
    case 'resources/list':
        reply($req['id'], ['result' => ['resources' => [['uri' => UI, 'name' => 'Drawing Hand view', 'mimeType' => MIME]]]]);
    case 'resources/read':
        if (($params['uri'] ?? '') !== UI) reply($req['id'], ['error' => ['code' => -32002, 'message' => 'Not found']]);
        reply($req['id'], ['result' => ['contents' => [[
            'uri' => UI, 'mimeType' => MIME, 'text' => file_get_contents(__DIR__ . '/view.html'),
            '_meta' => ['ui' => [
                'csp' => ['frameDomains' => ['https://perchance.org'], 'resourceDomains' => ['https://image.pollinations.ai']],
                'domain' => substr(hash('sha256', $self), 0, 32) . '.claudemcpcontent.com',
            ]],
        ]]]]);
    default:
        reply($req['id'], ['error' => ['code' => -32601, 'message' => 'Method not found']]);
}
