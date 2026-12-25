Add-Type -AssemblyName System.Drawing
foreach ($n in @(16,32,48,128)) {
 $bmp = [Drawing.Bitmap]::new(512,512)
 $g = [Drawing.Graphics]::FromImage($bmp)
 $g.SmoothingMode = 'AntiAlias'
 $path = [Drawing.Drawing2D.GraphicsPath]::new()
 foreach ($a in @(@(0,0,180),@(304,0,270),@(304,304,0),@(0,304,90))) {$path.AddArc($a[0],$a[1],208,208,$a[2],90)}
 $path.CloseFigure()
 $brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,512,512),[Drawing.Color]::FromArgb(124,96,255),[Drawing.Color]::FromArgb(66,40,185),55)
 $g.FillPath($brush,$path)
 $pen = [Drawing.Pen]::new([Drawing.Color]::White,53)
 $pen.StartCap=$pen.EndCap='Round'
 $g.DrawBezier($pen,104,330,176,90,200,427,319,209)
 $g.FillPolygon([Drawing.Brushes]::Aquamarine,[Drawing.Point[]]@('330,78','355,140','420,166','355,192','330,256','304,192','240,166','304,140'))
 $small = [Drawing.Bitmap]::new($bmp,$n,$n)
 $small.Save((Join-Path (Get-Location) "public/$n.png"),[Drawing.Imaging.ImageFormat]::Png)
 $small.Dispose();$g.Dispose();$bmp.Dispose()
}
