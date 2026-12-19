' Loans.vb. The lending service: five operations over one helper library.
' Invented for the framework's tests. No real system stands behind it.
Imports System.Data
Imports DbHelper

Public Class Loans

    Public Function Loan_History(ByVal MemberId As Integer) As String
        Dim rows As DataTable = Db.Table("select m.name, m.phone, l.title, l.loaned, l.returned from loans l join members m on m.member_id = l.member_id where l.member_id = @member", MemberId)
        Dim lines As New ArrayList()
        For Each r As DataRow In rows.Rows
            lines.Add(String.Join(",", r.ItemArray))
        Next
        Return String.Join(vbLf, lines.ToArray())
    End Function

    Public Function Due_Date(ByVal ItemType As String, ByVal LoanDate As Date) As String
        Dim rows As DataTable = Db.Table("select days from loan_periods where item_type = @type", ItemType)
        If rows.Rows.Count = 0 Then
            Return "1900-01-01"
        End If
        Dim days As Integer = 0
        If Not IsDBNull(rows.Rows(0)("days")) Then
            days = CInt(rows.Rows(0)("days"))
        End If
        Return LoanDate.AddDays(days).ToString("yyyy-MM-dd")
    End Function

    Public Function Fine_Amount(ByVal LoanId As Integer) As String
        Try
            Dim card As String = Card_Check(CStr(Db.Scalar("select card_number from loans where loan_id = @id", LoanId)))
            Dim rows As DataTable = Db.Table("select due, returned, paid, cost, branch from loans where loan_id = @id", LoanId)
            If card = "" OrElse rows.Rows.Count = 0 Then
                Return "no such loan"
            End If
            Dim row As DataRow = rows.Rows(0)
            Dim due As Date = CDate(row("due"))
            Dim returned As Date = Date.Today
            If Not IsDBNull(row("returned")) Then
                returned = CDate(row("returned"))
            End If
            If returned <= due Then
                Return "0"
            End If
            If CBool(row("paid")) Then
                Return "Loan already paid."
            End If
            Dim late As Integer = DateDiff("d", due, returned) + 1
            late = late - ClosedDays(CStr(row("branch")), due, returned)
            Dim pence As Integer = Math.Min(late * 20, CInt(row("cost")))
            Return CStr(pence)
        Catch ex As Exception
            Return ex.Message
        End Try
    End Function

    ' The desk application has its own copy of this check.
    ' Dim f As New FineForm()
    ' f.Check(LoanId)
    ' If f.Pence < 0 Then MsgBox("negative fine")

    Public Function Renew_Loan(ByVal LoanId As Integer) As String
        Dim rows As DataTable = Db.Table("select due, item_type, member_id from loans where loan_id = @id", LoanId)
        Dim held As Object = Db.Scalar("select count(*) from loans where member_id = @member", rows.Rows(0)("member_id"))
        If CInt(held) >= 10 Then
            Return "Renewal refused: 10 loans held"
        End If
        Dim due As Date = CDate(rows.Rows(0)("due"))
        Dim item As String = CStr(rows.Rows(0)("item_type"))
        Return Due_Date(item, due)
    End Function

    ' Closing days. One block per branch, written as each branch asked for
    ' it, at different times and by different people.
    Private Function ClosedDays(ByVal Branch As String, ByVal From As Date, ByVal [To] As Date) As Integer
        Dim rows As DataTable = Db.Table( _
            "select weekday, from_date from closing_days where branch = @branch", Branch)
        If rows.Rows.Count = 0 Then
            Return 0
        End If
        Dim weekday As Integer = CInt(rows.Rows(0)("weekday"))
        Dim closed As Integer = 0
        Dim day As Date = From.AddDays(1)
        Select Case Branch
            Case "NORTH"
                ' North closes on one weekday, and the return day is never closed.
                While day < [To]
                    If day.DayOfWeek = weekday Then closed = closed + 1
                    day = day.AddDays(1)
                End While
            Case "SOUTH"
                ' South closes two weekdays, the stored one and the day after it.
                While day <= [To]
                    If day.DayOfWeek = weekday Or day.DayOfWeek = (weekday + 1) Mod 7 Then closed = closed + 1
                    day = day.AddDays(1)
                End While
            Case "MOBILE"
                ' The mobile library never closes, whatever the table says.
                closed = 0
            Case "EAST"
                ' East counts closing days only from the date in the table.
                While day <= [To]
                    If day.DayOfWeek = weekday And day >= CDate(rows.Rows(0)("from_date")) Then closed = closed + 1
                    day = day.AddDays(1)
                End While
            Case Else
                While day <= [To]
                    If day.DayOfWeek = weekday Then closed = closed + 1
                    day = day.AddDays(1)
                End While
        End Select
        Return closed
    End Function

    ' The check character of a library card number.
    Public Function Card_Check(ByVal CardNumber As String) As String
        If CardNumber Is Nothing Then
            Return ""
        End If
        If Len(CardNumber) < 9 Then
            Return ""
        End If
        Dim head As Short = CShort(Mid(CardNumber, 1, 5))
        Dim tail As Short = CShort(Mid(CardNumber, 6, 4))
        Dim sum As Integer = 0
        For w As Integer = 2 To 5
            sum = sum + (tail Mod 10) * w
            tail = tail \ 10
        Next
        For w As Integer = 6 To 10
            sum = sum + (head Mod 10) * w
            head = head \ 10
        Next
        Dim check As Integer = (11 - sum Mod 11) Mod 11
        If check = 10 Then
            Return "X"
        End If
        Return CStr(check)
    End Function

    Public Function Branch_Codes() As String
        Dim rows As DataTable = Db.Table("select branch from closing_days")
        Dim codes As New ArrayList()
        For Each r As DataRow In rows.Rows
            codes.Add(CStr(r("branch")))
        Next
        Return String.Join(",", codes.ToArray())
    End Function
End Class
