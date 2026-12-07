param([string]$Entrada, [string]$Salida, [int]$X, [int]$Y, [int]$W, [int]$H)
# JPEG/PNG -> crudo (uint32 ancho, alto + RGBA), recortando el rectángulo de la imagen
Add-Type -AssemblyName PresentationCore, WindowsBase
$b = New-Object System.Windows.Media.Imaging.BitmapImage; $b.BeginInit(); $b.CacheOption='OnLoad'; $b.UriSource=[Uri]$Entrada; $b.EndInit()
$bm = New-Object System.Windows.Media.Imaging.FormatConvertedBitmap($b, [System.Windows.Media.PixelFormats]::Bgra32, $null, 0)
$c = New-Object System.Windows.Media.Imaging.CroppedBitmap($bm, (New-Object System.Windows.Int32Rect($X,$Y,$W,$H)))
$px = New-Object byte[] ($W*$H*4); $c.CopyPixels($px, $W*4, 0)
for ($i=0; $i -lt $px.Length; $i+=4) { $t=$px[$i]; $px[$i]=$px[$i+2]; $px[$i+2]=$t }
$s=[IO.File]::Create($Salida); $s.Write([BitConverter]::GetBytes([uint32]$W),0,4); $s.Write([BitConverter]::GetBytes([uint32]$H),0,4); $s.Write($px,0,$px.Length); $s.Close()
"$Salida ${W}x${H}"
