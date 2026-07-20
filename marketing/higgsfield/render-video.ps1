$ErrorActionPreference = 'Stop'

$assets = Join-Path $PSScriptRoot 'assets'
$render = Join-Path $assets '.render'
New-Item -ItemType Directory -Force -Path $render | Out-Null

function Invoke-Ffmpeg {
    param([string[]]$Arguments)
    & ffmpeg @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "FFmpeg failed with exit code $LASTEXITCODE"
    }
}

function New-StillSegment {
    param(
        [string]$InputFile,
        [double]$Duration,
        [string]$VideoFilter,
        [string]$OutputFile
    )

    Invoke-Ffmpeg @(
        '-y', '-loop', '1', '-framerate', '30', '-i', $InputFile,
        '-vf', $VideoFilter, '-t', $Duration.ToString([Globalization.CultureInfo]::InvariantCulture),
        '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', $OutputFile
    )
}

Push-Location $assets
try {
    $horizontal = @(
        @{ Name = 'h01.mp4'; Input = 'pristino-key-visual-16x9.png'; Duration = 4.8; Filter = "scale=2304:-2,zoompan=z='min(zoom+0.00055,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=4.45:d=0.35" },
        @{ Name = 'h02.mp4'; Input = 'pristino-public-report.png'; Duration = 5.0; Filter = "scale=2050:-2,crop=1920:1080,zoompan=z='min(zoom+0.0003,1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.3,fade=t=out:st=4.7:d=0.3" },
        @{ Name = 'h03.mp4'; Input = 'pristino-flow-infographic-4k.png'; Duration = 27.2; Filter = "zoompan=z=2:x='min((iw-iw/zoom)*on/816,(iw-iw/zoom))':y='(ih-ih/zoom)*0.46':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=26.85:d=0.35" },
        @{ Name = 'h04.mp4'; Input = 'pristino-key-visual-16x9.png'; Duration = 6.5; Filter = "scale=2304:-2,zoompan=z='if(eq(on,0),1.08,max(zoom-0.0004,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=6.15:d=0.35" },
        @{ Name = 'h05.mp4'; Input = 'pristino-flow-infographic-4k.png'; Duration = 4.5; Filter = "scale=1920:1080,fade=t=in:st=0:d=0.35,fade=t=out:st=4.15:d=0.35" }
    )

    foreach ($segment in $horizontal) {
        New-StillSegment -InputFile $segment.Input -Duration $segment.Duration -VideoFilter $segment.Filter -OutputFile (Join-Path $render $segment.Name)
    }

    $horizontalList = Join-Path $render 'horizontal.txt'
    $horizontal | ForEach-Object { "file '$((Join-Path $render $_.Name).Replace("'", "''"))'" } | Set-Content -Encoding ascii $horizontalList

    Invoke-Ffmpeg @(
        '-y', '-f', 'concat', '-safe', '0', '-i', $horizontalList,
        '-f', 'lavfi', '-t', '48', '-i', 'sine=frequency=110:sample_rate=48000',
        '-f', 'lavfi', '-t', '48', '-i', 'sine=frequency=164.81:sample_rate=48000',
        '-f', 'lavfi', '-t', '48', '-i', 'anoisesrc=color=pink:sample_rate=48000:amplitude=0.01',
        '-filter_complex', "[0:v]subtitles=pristino-promo-es.srt:force_style='FontName=Segoe UI,FontSize=25,PrimaryColour=&H00FFFFFF,OutlineColour=&HCC071410,BorderStyle=3,Outline=1,Shadow=0,MarginV=45,Alignment=2',setsar=1[v];[1:a]volume=0.024[a1];[2:a]volume=0.014[a2];[3:a]lowpass=f=900,volume=0.10[a3];[a1][a2][a3]amix=inputs=3:normalize=0,afade=t=in:st=0:d=2,afade=t=out:st=45:d=3[a]",
        '-map', '[v]', '-map', '[a]', '-t', '48', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
        '-c:a', 'aac', '-b:a', '160k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        'pristino-promo-16x9.mp4'
    )

    $vertical = @(
        @{ Name = 'v01.mp4'; Input = 'pristino-poster-9x16.png'; Duration = 6.0; Filter = "scale=1200:-2,zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,fade=t=in:st=0:d=0.3,fade=t=out:st=5.7:d=0.3" },
        @{ Name = 'v02.mp4'; Input = 'pristino-key-visual-16x9.png'; Duration = 4.0; Filter = "scale=-2:1920,crop=1080:1920:(iw-ow)*0.40:0,fade=t=in:st=0:d=0.3,fade=t=out:st=3.7:d=0.3" },
        @{ Name = 'v03.mp4'; Input = 'pristino-public-report.png'; Duration = 5.0; Filter = "scale=1080:-2,pad=1080:1920:0:(oh-ih)/2:color=#071410,fade=t=in:st=0:d=0.3,fade=t=out:st=4.7:d=0.3" },
        @{ Name = 'v04.mp4'; Input = 'pristino-poster-9x16.png'; Duration = 3.0; Filter = "scale=1080:1920,fade=t=in:st=0:d=0.3,fade=t=out:st=2.7:d=0.3" }
    )

    foreach ($segment in $vertical) {
        New-StillSegment -InputFile $segment.Input -Duration $segment.Duration -VideoFilter $segment.Filter -OutputFile (Join-Path $render $segment.Name)
    }

    $verticalList = Join-Path $render 'vertical.txt'
    $vertical | ForEach-Object { "file '$((Join-Path $render $_.Name).Replace("'", "''"))'" } | Set-Content -Encoding ascii $verticalList

    Invoke-Ffmpeg @(
        '-y', '-f', 'concat', '-safe', '0', '-i', $verticalList,
        '-f', 'lavfi', '-t', '18', '-i', 'sine=frequency=110:sample_rate=48000',
        '-f', 'lavfi', '-t', '18', '-i', 'sine=frequency=164.81:sample_rate=48000',
        '-f', 'lavfi', '-t', '18', '-i', 'anoisesrc=color=pink:sample_rate=48000:amplitude=0.01',
        '-filter_complex', "[0:v]subtitles=pristino-social-es.ass,setsar=1[v];[1:a]volume=0.024[a1];[2:a]volume=0.014[a2];[3:a]lowpass=f=900,volume=0.10[a3];[a1][a2][a3]amix=inputs=3:normalize=0,afade=t=in:st=0:d=1,afade=t=out:st=16:d=2[a]",
        '-map', '[v]', '-map', '[a]', '-t', '18', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
        '-c:a', 'aac', '-b:a', '160k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        'pristino-social-9x16.mp4'
    )
}
finally {
    Pop-Location
}
