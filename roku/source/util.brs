' Small helpers shared by the screens.

' This TV's key to your movies, kept on the TV (Roku's registry). "" = not linked yet.
function LoadToken() as String
    sec = CreateObject("roRegistrySection", "moviemarkey")
    if sec.Exists("token") then return sec.Read("token")
    return ""
end function

sub SaveToken(token as String)
    sec = CreateObject("roRegistrySection", "moviemarkey")
    if token = "" then
        sec.Delete("token")
    else
        sec.Write("token", token)
    end if
    sec.Flush()
end sub

' A number as text without the space Str() adds: 4.5 -> "4.5", 5 -> "5"
function NumText(n as Dynamic) as String
    if n = invalid then return ""
    return Str(n).Trim()
end function

' "2006 · 130 min · Mystery, Thriller"
function MetaLine(movie as Object) as String
    parts = []
    if movie.year <> invalid then parts.Push(NumText(movie.year))
    if movie.runtime <> invalid then parts.Push(NumText(movie.runtime) + " min")
    if movie.genres <> invalid and movie.genres.Count() > 0 then parts.Push(JoinText(movie.genres, ", "))
    return JoinText(parts, "  ·  ")
end function

function JoinText(list as Object, sep as String) as String
    out = ""
    for i = 0 to list.Count() - 1
        if i > 0 then out = out + sep
        out = out + list[i]
    end for
    return out
end function

' "Directed by Christopher Nolan  ·  With Hugh Jackman, Christian Bale"
function ByLine(movie as Object) as String
    out = ""
    if movie.director <> invalid and movie.director <> "" then out = "Directed by " + movie.director
    if movie.cast <> invalid and movie.cast.Count() > 0
        cast = []
        for i = 0 to movie.cast.Count() - 1
            if i < 3 then cast.Push(movie.cast[i])
        end for
        if out <> "" then out = out + "  ·  "
        out = out + "With " + JoinText(cast, ", ")
    end if
    return out
end function

' Markey's guess, like the gold rating on the website: "Markey's guess: 4.5 / 5"
function GuessText(score as Dynamic) as String
    if score = invalid then return ""
    return "Markey's guess: " + NumText(score) + " / 5"
end function

' Each genre's colour from the website (src/ui/dom.js genreColour), for movies with no poster.
function GenreColor(genres as Dynamic) as String
    colors = {
        "Action": "0xE8343EFF", "Comedy": "0xF2B705FF", "Drama": "0xA8395EFF", "Horror": "0x9A1B30FF",
        "Sci-Fi": "0x2164D4FF", "Crime": "0x5F7590FF", "Thriller": "0x45568CFF", "Romance": "0xF0475EFF",
        "Animation": "0x16A9C4FF", "Family": "0x2FB57AFF", "Fantasy": "0x8F4FD8FF", "Mystery": "0x3A5EA0FF",
        "Adventure": "0xF07C1FFF", "Documentary": "0x6F9A58FF", "War": "0x767D3EFF", "Western": "0xB8652CFF",
        "Musical": "0xF0569BFF", "History": "0x9C6B3FFF", "Biography": "0x8A6FE0FF", "Sport": "0x1F9E5CFF"
    }
    if genres <> invalid and type(genres) = "roArray" and genres.Count() > 0
        c = colors[genres[0]]
        if c <> invalid then return c
    end if
    return "0x3A1220FF"
end function

' Starts a call to the server. The caller keeps the returned task and watches its "response".
function CallApi(body as Object, handler as String) as Object
    task = CreateObject("roSGNode", "ApiTask")
    task.request = body
    task.ObserveField("response", handler)
    task.control = "RUN"
    return task
end function
