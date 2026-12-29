# Lista odtwarzaczy, ktore widzi Windows: program|stan (4 = gra)|tytul|wykonawca
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await($op, $type) { $t = $as.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(5000); $t.Result }
$M = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$P = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
[Console]::OutputEncoding = [Text.Encoding]::UTF8
foreach ($s in (Await ($M::RequestAsync()) $M).GetSessions()) { $i = Await ($s.TryGetMediaPropertiesAsync()) $P; "$($s.SourceAppUserModelId)|$([int]$s.GetPlaybackInfo().PlaybackStatus)|$($i.Title)|$($i.Artist)" }
